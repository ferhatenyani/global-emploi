# JobMarket — Architecture

A remote-jobs platform for Algeria. A standalone TypeScript pipeline pulls jobs
from public APIs, normalizes them into one canonical shape, and writes them to
Supabase. Users set a profile and get emailed when new matching jobs appear. A
Next.js web app reads the jobs (cached).

> **Monorepo:** ingestion pipeline (`src/`), Next.js apps (`apps/web`,
> `apps/admin`), shared packages (`packages/`). The pipeline is still a fully
> standalone TS/Node module — persistence sits behind one interface and it shares
> `src/types.ts` with the apps.
>
> **Section numbers are load-bearing.** Source comments, migrations and workflows
> cite `§4b`/`§4c`/`§4d`/`§5`/`§9` by name — renumber a section and you break
> those pointers. Sections are short on purpose; the *why* behind anything
> subtle lives in the file it governs, and this doc points at it.

### Status at a glance

| Piece | State |
|---|---|
| Sources (9 built, **7 active**: remotive/remoteok/himalayas/jobicy/ats/arbeitnow/**job_bank**) + canonical schema, normalize, zod-validate, HTTP resilience | ✅ live |
| **Visa-sponsored + region-open sourcing** (§4c) | ✅ live — `ats` curated to **27 employers** (15 visa-sponsor + 12 region-open) + arbeitnow's server-side `?visa_sponsorship=true` view |
| **Sponsored-destination gate** — relocation bounded to CA/FR/IT/BE/AU/ES (§4d) | ✅ **live** — `src/location/` on master, `0037`–`0039` applied 2026-08-15, `country` back-filled for both emitting sources (ats 2,657 + arbeitnow 154). `ineligible` 2,057 → 4,451 on back-fill (+2,394 sponsored flips, vs ~2,366 forecast) → **7,639** after the recompute. CHECK validated, `INGEST_ELIGIBILITY_FILTER` back `on` after a 6/6 clean run. **Only open item:** purge the 7,639-row backlog (§4d step 4) |
| **Out-of-scope country gate** — unclaimed listings bounded to countries we serve (§4e) | ⚠️ **built, not rolled out** — TS rule + `0040` written 2026-08-21 after an audit found **761 of 2,571 served rows (29.6%) physically US**, 751 of them `ats` rows that already stored `country='US'`. Measured effect: served 2,571 → 1,338, US 761 → **190**. **Next:** apply `0040`, one `fetch:all` with `INGEST_ELIGIBILITY_FILTER=off`, census, then recompute (§4e) |
| **Physical `location.country`** (was hardcoded `null` everywhere) | ✅ populated for `ats` + `arbeitnow` via the curated gazetteer; 82.9% of live labels resolve (§4d) |
| **Candidate eligibility model** (facts + dictionary + verdict + ingest gate) | ✅ live (§4b) |
| **Canada Job Bank — foreign-candidate feed** (§4f) | ✅ **live** — re-activated 2026-08-24 on the `fglo=1` Atom feed (the open-data CSV route was deleted: no employer, no visa signal, 410 URLs). 7,861 foreign-candidate postings live, ~120/day new, ingested as the rolling 48h window (69–75/run). Smoke run: 74 fetched → **74/74 eligible**. Needs `0041` applied before the next Supabase sweep |
| Migrations `0001`–`0039` | ✅ applied to live DB (`0037`+`0038` on 2026-08-15, `0039` same day). Forward-only — never edit an applied migration. `0023`–`0030` have duplicate-numbered pairs and apply in filename-sort order. **Written but NOT applied:** `0040` (§4e out-of-scope gate), `0041` (§4f per-source staleness windows). Next number is **`0042`** |
| `SupabaseJobStore` writes live · scheduling (`fetch:all` 8-hourly, `notify:users` daily, nightly pg_cron prune) · health gate | ✅ live (§5) |
| **Ingestion run-history** (`ingestion_runs` + `record_ingestion_runs`) | ✅ substrate + write path — relative-drop detector + admin dashboard still to build (§5) |
| **Notification worker** (matcher + digest email) | ✅ built & wired — pending only the `RESEND_API_KEY` secret value |
| Automated tests | ✅ vitest, 30 files — every active source's normalizer, the eligibility rule + gate contract, gazetteer, salary parser, config, http/html. Saved-payload fixtures per source are still thin |
| **Apps → Supabase (read side)** | ✅ live — both apps default to `apps/{web,admin}/lib/repos/*.real.ts`; `@jobmarket/mock` retained as per-repo dev fallback behind `NEXT_PUBLIC_USE_MOCK_*` flags (gated on `NODE_ENV !== 'production'`) |
| Cross-source dedup | ⏸️ deferred (0.1% overlap measured — not worth it) |

---

## 1. Pipeline — snapshot + reconcile

Per active source, each run:

```
1. checkConfig → skip cleanly if creds missing (never crash siblings)
2. Fetch       → call source API (retry/backoff/timeout, rate-limited)
3. Normalize   → map into ONE canonical shape (src/types.ts)
4. Validate    → zod-check each row; drop+log invalid, never throw
5. Upsert      → keyed by fingerprint: new = INSERT, seen = UPDATE
6. Expire      → jobs gone from the source → status = 'expired'
```

We snapshot what each source lists *now*, then move the DB to match — not "scrape
and dump", so junk never piles up.

**Core invariants**
- **Fingerprint** `sha1(source_name:external_id)` → same job re-seen = same row, so
  upserts are **idempotent**.
- **Lifecycle fields owned by the store, not fetchers:** `first_seen_at` (set once),
  `last_seen_at` (bumped each run), `status`, `expired_at`.
- **Sources are isolated** (`Promise.allSettled` + per-source `try/catch`) and **a
  failed fetch can't wipe a source** — `expire_missing_jobs` no-ops on an empty
  seen-list.
- **No `raw_json` in Supabase** (5–20 KB/row would burn the free tier) — full
  payload stays in the local store.

**Normalizer quirk — free-text salary (`util/salary.ts`).** Remotive and Ashby give
pay as display text only (`"€76K – €185K • Offers Equity"`). `parseMoneyRange`
emits numbers **only** when a currency is detected **and** the number is
currency-anchored or range-linked to one that is — so years, `#4521` ref tags,
`15%` and `401k` are dropped rather than mistaken for pay. Pinned by
`util/salary.test.ts`.

---

## 2. Module map (ports & adapters)

```
src/
  types.ts          Canonical schema (zod) — SINGLE source of truth, shared w/ apps
  config.ts         All env reads, centralized + typed (incl. AUDIENCE_* / ingest gate)
  eligibility/      vocab.ts (label→token dictionary) · build.ts · evaluate.ts (decision rule)
  location/         gazetteer.ts (city/subdivision→ISO-2) · resolve.ts (free-text label → country)
  sources/          SourceFetcher port · SOURCES registry + ACTIVE_SOURCE_NAMES
    <source>/       client.ts (fetch) · normalize.ts (→ canonical) · index.ts
  store/            JobStore port · LocalJsonJobStore (dev) · SupabaseJobStore (live, ingest gate)
  notify/           digest worker: worker.ts · email.ts (Resend) · types.ts
  pipeline/         runSource.ts (error-isolated) · report.ts
  util/             http (retry) · supabaseRpc · net · html · salary · fingerprint …
  scripts/          fetch:<source> · fetch:all · notify:users · sweep:stale · purge:ineligible · …
.github/workflows/  fetch-jobs.yml (8-hourly) · notify.yml (daily) · probe-ats.yml (weekly)
```

**The pipeline depends only on two interfaces** (`SourceFetcher`, `JobStore`).
Adding a source = one folder + registry entry. Swapping persistence = one factory
line. This is what makes everything cheap to change.

**Migrations (`supabase/migrations/`).** Each file's header states its own purpose
and runbook — that is the authoritative description; this is only a map of the
groups so you know where to look:

| range | theme |
|---|---|
| `0001`–`0008` | core schema (jobs · users/profiles/notifications) · sweep · upsert split + batch-dedupe · read grants · pg_cron prune · notify worker |
| `0009`–`0011` | **eligibility**: `elig_*` columns, `audience_verdict`, `audience_verdict_of`, recompute/prune RPCs, audience tz band as a parameter |
| `0012`–`0016` | run-history · `expire_stale` floor · P3 security hardening (`role_of()`, `worker_state` deny-all) · index cleanup · `store_summary()` |
| `0017`–`0022` | notify greeting/role RPC/health view · tz **soft fallback** (needs recompute) · matcher eligibility gate · dedup on `status='sent'` only |
| `0023`–`0030` | notify log upsert + `read_at` · recency floor + `delete_my_account` · perf indexes + `expire_aged_jobs` · `profiles.status` · admin audit log + RLS audience read-gate · notifications **outlive** jobs + per-role statement timeouts |
| `0031`–`0036` | curated-keyword phrase match · RLS audit-overload hardening · revoke latent grants · `first_seen_at` index · notifications retention · notification stats |
| `0037`–`0038` | **sponsored-destination gate** + gate **input** hardening (§4d) — applied 2026-08-15; both are pure DDL and moved no row's verdict |
| `0040` | **out-of-scope country gate** for unclaimed listings (§4e) — written 2026-08-21, **not yet applied**. Pure DDL; adds `unknown_unless_out_of_scope` and widens `audience_verdict_of`/`recompute_audience_verdict` to 14/7 args |

---

## 3. Persistence (Supabase, write side live)

`createJobStore()` picks `LocalJsonJobStore` (dev, file-based) or `SupabaseJobStore`
by `JOB_STORE` env. The Supabase store is **RPC-pure over `fetch`** (no SDK): it
touches the DB only through `SECURITY DEFINER` RPCs (`upsert_jobs` batches ~500
rows and returns an `{inserted, updated}` split; `expire_missing_jobs`;
`expire_stale_jobs`), so `service_role` needs no table grants.

**Write-path reliability guards.** (1) `expire_stale_jobs` is floored **at the DB**
(`0013` raises `22023` on `p_days < 1`), so `p_days = 0` can never resolve to
`last_seen_at < now()` and wipe every active job even if a future caller bypasses
the TS check; `config.ts` also crashes at startup on `EXPIRY_STALE_DAYS < 1`.
(2) `upsert_jobs` alone runs on a longer per-attempt timeout and fewer retries
(`UPSERT_TIMEOUT_MS` 90s, `UPSERT_MAX_RETRIES` 3) so a heavy-but-merely-slow batch
isn't aborted at the 30s default and retried into a storm. (`LocalJsonJobStore`
rewrites the whole JSON file per upsert — fine for dev, irrelevant in prod.)

**Read side is live.** Both apps route through `apps/{web,admin}/lib/repos/index.ts`,
which picks between the Supabase implementation (`*.real.ts`, default) and the
seeded `@jobmarket/mock` repos per domain based on `NEXT_PUBLIC_USE_MOCK_*` env
flags. The flags are gated on `NODE_ENV !== 'production'` so a stray `true` in
a prod build is statically eliminated at `next build` — production always reads
the real backend. Signatures match 1:1 across real and mock, so call sites are
unaware of which implementation is bound. The table grants that make this work
are `0005` (jobs) and `0010` (user tables) — an RLS policy alone leaves the
browser at `42501` without the role-level `GRANT SELECT`.

---

## 4. Lifecycle & expiry (Decision 1B+C)

A partial fetch must not make the rest of a source look "missing" and get wrongly
expired. Two complementary mechanisms:

- **Complete sources** (remotive, remoteok) fetch their whole active set → per-run
  `markMissingAndExpire` is correct and tight. **Truncation guard:** a run can
  disown that claim by returning `SourceFetchResult.completeSet=false` when it
  detects a cut-short response (Remotive: board `total-job-count` exceeds the jobs
  returned, or the count hit `REMOTIVE_LIMIT`); the pipeline then skips per-run
  expiry for *that* run and logs a loud warn. Absent ⇒ complete, the safe default.
- **Windowed sources** (himalayas, jobicy) pull a *freshest window* of a bigger
  board → `fetchesCompleteSet=false`, **skip** per-run expiry (it would flap live
  jobs every cycle), and rely on the **staleness sweep** (`expire_stale_jobs`,
  default 3 days) after every **healthy** `fetch:all`. The sweep is also the global
  net for a source going quiet, and is floored at ≥ 1 day in both places (§3).

**Ingest freshness gate (before upsert).** `runSource` drops any job whose
`posted_date` is older than `MAX_JOB_AGE_DAYS` (default 60) — so years-old ATS
evergreen reqs can't enter as `active` and reactivate every fetch — or more than 2
days in the future, which catches a malformed date (ms epoch read as seconds) that
would pin itself atop every recency sort. A null/unparseable date is **kept** (the
sweep is the net for those). It only works if `posted_date` is the *true* posting
date: the Greenhouse normalizer reads **`first_published` only**, never
`updated_at` ("last edited"), which would let a recently-edited evergreen req
masquerade as fresh.

**Inventory is a knob.** Himalayas is ~94% of volume; the full board is ~91k jobs
(~4,800 requests). `HIMALAYAS_MAX_PAGES=200` pulls a freshest ~3,800-job window and
the sweep ages out the rest. Raise it toward ~4,800 to carry the whole board.

---

## 4b. Candidate eligibility — *who may take the job* (Decision 10)

The board serves a target audience (default: **the Maghreb** — DZ/MA/TN/LY/MR).
Most remote listings are region-locked (mostly US-only). The old code stuffed that
*candidate* restriction into the job's physical `location`, conflating "where the
work is" with "who may take it", and kept only the first restriction label. Both
are fixed: the restriction is stored as **audience-independent facts**.

```
CanonicalJob.eligibility (zod, src/types.ts)
  worldwide  bool           open to anyone
  regions    string[]       WORLDWIDE/AFRICA/MENA/EMEA/EUROPE/EU/NORTH_AMERICA/
                            AMERICAS/LATAM/APAC/ASIA/MIDDLE_EAST
  countries  string[]       ISO-2 candidate-allowed countries
  timezones  number[]|null  allowed UTC offsets when the source gives them
  visa       not_required | sponsored | required_unknown | null
  raw        string|null    original label(s), for audit + re-mapping
```

For the 4 remote boards `location` is physical-only (hence null) and
`visa='not_required'` (remote ⇒ no work visa).

**The dictionary is the asset.** `eligibility/vocab.ts` maps free text ("United
States", "EMEA", "Côte d'Ivoire") onto the two controlled vocabularies: full ISO
3166-1 + region tokens + real-world aliases, matched on a *folded* key and
**exact, never substring** ("Niger" can't match inside "Nigeria"). A label is
matched whole first (so comma-bearing ISO names survive), then split on `, / ; | &`
and re-matched. A country never implies its region (South Africa→`ZA`, not
`AFRICA`), so the axes stay orthogonal; unmapped labels are dropped, never guessed.
The **schema enforces both vocabularies** (region enum, `/^[A-Z]{2}$/`), so a
normalizer or curated-ATS typo dies at validation rather than producing a silent
false verdict.

**The decision rule lives once** — `evaluateEligibility(audience, job)` →
`eligible | ineligible | unknown` (`eligibility/evaluate.ts`), the **audience is
config** (`AUDIENCE_*`), so serving a different market is a config change, not a
re-ingest:

```
if visa=sponsored ∧ is_remote≠remote → destination gate (§4d)
hasGeoLock   = regions≠∅ ∨ countries≠∅              # job states an explicit candidate lock
geoOpen      = worldwide ∨ regions∩audience.regions ∨ countries∩audience.countries
tzOpen       = timezones≠null ∧ timezones∩audience.timezones   # soft signal, band is CONFIG
locationOpen = geoOpen ∨ (¬hasGeoLock ∧ tzOpen)     # tz is a FALLBACK, not co-equal
if locationOpen:  remote ∧ visa≠required_unknown → eligible;
                  else visa=not_required → eligible; else UNKNOWN-EXIT
elif regions or countries non-empty (stated but disjoint) → ineligible
else → UNKNOWN-EXIT

UNKNOWN-EXIT:     country gate (§4e) — the listing claimed nothing, so if it
                  requires presence in a country we don't serve → ineligible;
                  otherwise unknown
```

*Why tz is gated on the absence of a geo lock (`0020`).* OR-ing timezone at the
same level as the geo signals leaked a whole class: Himalayas "France only" jobs
are UTC+1, inside the Maghreb band `[0,1,2,3]`, so a `countries={FR}` lock disjoint
from the audience was overridden by tz overlap → `eligible`, written to the serving
set *and* emailed. A stated-but-disjoint lock is now authoritative. `0020` required
a one-shot `recompute_audience_verdict(…)` after apply (done).

**Where the verdict lives.** Computed in **TypeScript at ingest** (canonical) and
written to `jobs.audience_verdict`, so the serving query is a plain read backed by
`jobs_audience_active_idx` (`status='active' AND audience_verdict<>'ineligible'`),
which supersedes `0001`'s active-only index (dropped in `0015`). The SQL **mirror**
(`audience_verdict_of`) exists for one reason: `recompute_audience_verdict(...)`
re-derives every row's verdict from the stored facts on an audience change,
**without re-ingesting**. *Drift risk is bounded on purpose* — the SQL only
set-intersects already-normalized tokens; the large, drifting part (the label
dictionary) lives **only in TS**, which is canonical. If they disagree, fix the SQL.

**Ingest gate.** `INGEST_ELIGIBILITY_FILTER=on` makes the *Supabase* store drop
only confirmed `ineligible` rows before writing (never `unknown`/`eligible`); the
**local store always keeps the full archive**, which is why the gate lives in
`SupabaseJobStore` rather than the pipeline. It is a **one-way lean**: dropped rows
can't be restored by `recompute_audience_verdict` if `AUDIENCE_*` later widens, so
leaving it off keeps the serving set fully recomputable. Rows already stored drain
*passively* once the gate is on (the sweep, ~`EXPIRY_STALE_DAYS`) or *actively* via
`npm run purge:ineligible` (dry-run by default).

**Measured split (2026-06-26, 4,140 active — the 4 remote boards only, pre-`ats`,
old `+1`-only band):** eligible 856 (20.7%), ineligible 3,242 (78.3%), unknown 42.
The tz soft signal is the single biggest lever — without it only **58 (1.4%)** were
eligible. Re-run `npm run bakeoff` for current 6-source numbers.

---

## 4c. Visa-sponsored + region-open sourcing (Decision 11)

Only ~2.7% of remote inventory is open to the audience, so the second and third
eligible routes were realized by **re-activating parked sources we already built**,
not by adding new ones.

- **ATS (primary, curated).** ATS feeds never state eligibility, so it comes from
  *curation*: `AtsCompany.eligibility` asserts per employer (`visaSponsor` /
  `globalRemote` / `regions` / `countries`) and `buildAtsEligibility`
  (`ats/shared.ts`) turns that hint + the posting's remoteness into canonical facts.
  **27 verified employers** (probed live 2026-06-30) in two buckets: **15
  visa-sponsors** (Stripe, Databricks, Datadog, Airbnb, Coinbase, Figma, Spotify,
  Notion…) whose on-site/hybrid roles → `sponsored`, and **12 region-open** ones
  (`regions:['EMEA']`, asserting their *remote* roles are open across EMEA, which
  overlaps the audience — francophone scale-ups Doctolib/Dataiku/Qonto/Alan… plus
  distributed GitLab/Remote.com/Elastic/Mozilla) whose on-site roles stay `unknown`.
  These are **company-level assertions, not per-posting guarantees**;
  `eligibility.raw` records *which* assertion fired, for audit. A `countries:['FR']`
  assertion would NOT reach the audience (FR isn't an audience country) — that's why
  francophone remote uses `EMEA`. **Tune coverage by editing the company list, never
  the eligibility contract**; `probe:ats` (weekly) keeps it from rotting silently.
  *Not filled:* Gulf/MENA, sub-Saharan-Africa and Canadian employers (Careem,
  Andela, Shopify, Coveo…) aren't hosted on greenhouse/lever/ashby — the only three
  supported providers — so every probed slug 404'd and was dropped rather than ship
  a rotting entry.
- **Arbeitnow (works, thin).** No `visa_sponsorship` field in the payload, but the
  API honors `?visa_sponsorship=true` **server-side** (the compliant filter) — that
  view → `sponsored`; the `?remote=true` view → `not_required`+`unknown`.
- **Negative findings:** Job Bank (65 columns, no LMIA flag), France Travail and
  Adzuna expose **no** structured visa signal — they'd add `required_unknown`
  noise, not eligible inventory (Decision 4).

**Measured (bake-off 2026-06-30): 3,487 eligible from 4,847 fetched** — 2,682
visa-sponsor + 805 region-open remote (0 before). ⚠ The visa-sponsor half is
**pre-`0037`**: the destination gate takes it **2,682 → 316** (§4d); region-open
remote is unaffected.

---

## 4d. Sponsored-destination gate — *where the relocation goes* (Decision 12)

`visa='sponsored'` short-circuits the location check on the correct reasoning that
*the candidate's* country is moot when the employer relocates them. But "candidate
location is moot" was silently also asserting **"any destination on earth
qualifies"** — a sponsored role in Tokyo scored `eligible` identically to one in
Paris. The relocation route is now bounded by the **job's own country**:

```
if visa=sponsored AND is_remote != 'remote':        # ← the gate only judges jobs
    c = trim(job.location.country) or null          #   that actually relocate you
    if c is null  → ineligible                      # strict default; 'unknown' if
                                                    #   SPONSOR_ALLOW_UNRESOLVED_COUNTRY
    → c ∈ AUDIENCE_SPONSOR_COUNTRIES ? eligible : ineligible
# everything below is byte-identical to the 0020 rule
```

**Remote listings are exempt, and the RULE enforces it — not the normalizers.**
The gate originally shipped claiming remote rows were safe "by construction"
(remote ⇒ `visa='not_required'`). **That was false:** `visa` and `is_remote` are
independent axes, and Arbeitnow derives `visa` from *which filtered view* surfaced
a row, so a slug in both `?visa_sponsorship=true` and `?remote=true` (96 live,
2026-08-15) normalizes to `sponsored` + `remote` — the gate then judged a
fully-remote `worldwide:true` listing by its employer's German office and returned
`ineligible`. Putting the exemption in the one canonical predicate makes it hold
for every source, present and future; `hybrid`/`on_site`/unknown stay gated.

**The gate only ever narrows** — sitting in France does not *promote* anything; an
on-site French job with no visa signal stays `unknown`. Pinned by four layers
rather than prose: a property test that the gate's two inputs cannot change any
remote row's verdict, a contract test running **real normalizer output** through
the rule (including the live remote+sponsored Arbeitnow shape), a
normalization-contract block enumerating every code point `.trim()` strips (the
list the SQL `ws` constant is built from), and SQL spot-checks in `0037`/`0038`.

### Where `location.country` comes from (`src/location/`)

ATS and Arbeitnow state location as one unstructured string — `"Paris, France"`,
`"Toronto"`, `"Hybrid"`, `"San Francisco, CA • New York, NY • United States"`,
`"Moorgate London"`. `resolveJobCountry(label)` makes that derivable for a
**curated** set of places and honestly `null` everywhere else, reusing
`eligibility/vocab.ts`'s ISO table (country *spellings* are the same question
either way) plus what vocab has no reason to know: a **city + subdivision
gazetteer**. Two passes:

1. **Authoritative** — country names (vocab's table + the location-only alias
   table) and subdivisions, spelled out *or* as a single-claimant code. Running
   subdivisions *with* countries is what makes `"London, Ontario"` — and
   `"London, ON"` — resolve to CA instead of coin-flipping on the city.
2. **Cities** — consulted only when pass 1 finds nothing, and **constrained** by
   any multi-claimant code in the label (below).

Within a pass, **two different countries ⇒ `null`**. Word windows inside a part are
matched **longest-first, stopping at the first hit**, so a sub-word of an
already-matched phrase can't add a bogus second country. `resolve.ts`'s header
carries the matching rules in full; what follows is only what a reader of *this*
doc needs to judge the gate.

**Every country name must be matchable at every position (2026-08-15 fix).** The
location-only alias table (`us`, `great britain`, `deutschland`, `italia`, …) was
matched as a whole label or comma-part *only*, while vocab's ISO names also matched
inside token windows. An alias-spelled country therefore never joined the
two-country check, so a multi-office label silently resolved to whichever country
happened to be spelled the ISO way: `"US-Chicago; …; Canada-Toronto"` → `CA` and
`"Remote in the US, Remote in Canada"` → `CA`, while the syntactically identical
`"US / Canada"` → `null`. Aliases are now matched exactly like ISO names (both
labels → `null`; `"US-Remote"`/`"US-SF"` gain `US` instead of staying unresolved).
What keeps the two-letter ones safe as free-floating words is the discipline
already in the module — whole-word exact keys (`us` never matches inside "Belarus")
and longest-window-first — while a genuine second country now yields `null`, the
documented answer. Measured on the live corpus (522 distinct labels / 2,661 rows):
**25 labels, 40 rows change**, 3 of them gate-relevant. Subdivision **codes** stay
whole-part-only — `or`, `in`, `me`, `act` are ordinary words.

**Ambiguity is biased toward `null`, deliberately.** A *wrong* resolution is a
confident lie in either direction: to an out-of-scope country it yields
`ineligible` (which the ingest gate deletes); to a destination country it offers a
candidate a relocation that does not exist. `null` is recoverable by a gazetteer
fix + recompute; a lie shown to a candidate is not. So bare names that straddle a
destination country are **omitted on purpose** (`cambridge`, `victoria`,
`waterloo`, `santiago`…) — do not "helpfully" add them back. `null` is not free
either: on the sponsored route it is `ineligible` under the strict default
(`SPONSOR_ALLOW_UNRESOLVED_COUNTRY=false`), because a relocation listing that won't
say which country you'd relocate TO can't be sold as one of six destinations.

#### `"City, ST"` — why codes get their own table (design rule 6)

Bare names were only half the defence. `"City, ST"` is the dominant North-American
ATS shape and dozens of US cities carry European names, so reading it on the city
alone invents a relocation both ways: `"Melbourne, FL"`→AU sells a Florida job as
relocation to Australia, while `"London, ON"`→GB and `"Victoria, BC"`→`null`
**delete** real Canadian tech markets. So the trailing code is read, not dropped.
`SUBDIVISION_CODE_CLAIMANTS` maps each code to **every country plausibly claiming
those letters** — **one claimant** (`ON`, `TX`) resolves in pass 1, **several**
(`CA`, `WA`, `TN`) never resolve and only *constrain* the city pass
(`"Vancouver, CA"` → CA, `"Venice, CA"` → `null`). Codes colliding with a
**destination market's own** provinces are a reason to doubt rather than evidence,
so `DESTINATION_COLLIDING_CODES` (`CT` Catania, `MI` Milano…) bars them from
resolving alone; without it `"Catania, CT"` → US deletes a real Italian job. The
per-entry rationale and the omitted-name list are in `gazetteer.ts` rules 4–6.

**Measured.** Live serving set (2026-08-09, 3,128 stored sponsored rows): **82.9%
of labels resolve**; of the rest, ~72% are genuinely not places (`"Hybrid"` 134,
`"In-Office"` 40, `"Distributed"` 28…). Bake-off 2026-08-10:

| source | fetched | eligible | └ remote/region-open | └ **sponsored** | ineligible |
|---|---|---|---|---|---|
| ats | 4,993 | 1,005 | 689 | **316** | 2,720 |
| arbeitnow | 303 | 3 | 0 | **3** | 300 |

The sponsored route goes **2,682 → 316 (−88%)**, region-open remote unchanged (316
predates the 2026-08-15 remote-exemption fix, so it understates and moves only in
the *recovering* direction). Destination split ≈ CA ≫ FR > AU > ES > IT ≫ BE —
**Belgium is zero**, a *curation* gap not a bug, since the 15 sponsors are almost
all US-based and the gate is filtering their non-US offices. Raising in-scope
inventory means curating employers headquartered in the six destination markets.
⚠ Arbeitnow is now marginal (3 of 303) — parked, not deleted (Decision 4).

### Applying it — order matters

`jobs.country` is NULL on every stored row and the gate reads that column, so
**recomputing before the pipeline back-fills it would mark every sponsored row
ineligible**. The safe order (also at the bottom of `0037`) — steps 1–2 done
2026-08-15:

1. ✅ Apply `0037`, then `0038` — neither changes **any data**. Do not skip `0038`:
   without it, step 3 is one lower-case list away from marking every sponsored row
   ineligible.
2. ⚠️ **IN PROGRESS — do not skip to step 3.** Deploy the pipeline change and run
   one `fetch:all` with **`INGEST_ELIGIBILITY_FILTER=off`** — `upsert_jobs` writes
   both `country` and the TS verdict, so the serving set converges on its own. With
   the gate on, the ~2,700 newly-ineligible rows are dropped *before* the write and
   are **not** recoverable by recompute (§4b, one-way lean).

   ✅ **Done 2026-08-15.** `arbeitnow` 154/154, `ats` **2,657/2,657** (`+27 new,
   ~2,630 updated`, `STATUS: OK`). Those are the only two sources that emit a
   non-null `country`, so the back-fill is complete.

   It took four attempts. Three runs — two on GitHub's runners — died on
   `57014 canceling statement due to statement timeout`, `ats` stalling at 500 then
   1,000 rows. The cause was the 500-row `UPSERT_BATCH`, not the gate: `himalayas`
   failed identically while writing `country: null`, and in the same runs every
   source small enough for ONE call (jobicy 100, arbeitnow 154, remotive 16)
   committed fine. Re-run at `UPSERT_BATCH_SIZE=150` it passed first time. Note
   raising `UPSERT_TIMEOUT_MS` is NOT a substitute — the cancel is the server's
   `statement_timeout`, which no client setting can extend.

   Effect on the serving set: stored `ineligible` went 2,057 → **4,451**, i.e.
   **+2,394** sponsored rows judged out of scope — against a §4d census that
   predicted ~2,366. The gate is behaving as measured.
3. ✅ **Done 2026-08-15 — `3,188` rows changed**, taking `ineligible` to **7,639**.
   Then the `0038` CHECK was validated (0 violators) and, after a clean 6/6
   `fetch:all`, `INGEST_ELIGIBILITY_FILTER` went back to `"on"`.
   `recompute_audience_verdict(..., '{CA,FR,IT,BE,AU,ES}', false)` re-judges rows
   the fetch didn't touch.

   ⚠️ **Run it in the SQL editor, not over PostgREST.** Invoked as an RPC it is
   `service_role` and inherits the same `statement_timeout` that broke the upsert —
   it returned `57014` on 2026-08-15. One `UPDATE` over ~12,700 rows calls
   `audience_verdict_of` twice per row (SET + WHERE), ~25k plpgsql invocations in a
   single statement. It is atomic, so a timeout rolls the whole thing back and costs
   nothing but time. `0030` left `postgres` and `service_role` without a
   `statement_timeout` override, so the editor is the path with room to finish; if
   it times out there too, the fix is a batched variant (`… where fingerprint in
   (select … limit N)`) in a new migration, not a longer timeout.

   **What it is NOT needed for:** the *served* set is already correct. Every fresh,
   active ATS/arbeitnow row got its verdict from the TS rule on the write path in
   step 2. The recompute only re-judges rows the fetch didn't touch — expired rows
   and postings the freshness gate dropped — which RLS does not serve anyway. So it
   is cleanup, not a correctness gate, and steps 4-5 do not depend on it.
4. Cleanup of the ineligible backlog is a **separate, deliberate** step
   (`purge:ineligible`, dry-run first), and once `country` is back-filled, promote
   `0038`'s CHECK from `NOT VALID` using the violator query in its runbook.
   ✅ **`0039` applied 2026-08-15**, and the purge now depends on it:
   `prune_ineligible_jobs` inherited `0009`'s unguarded `delete` while `saved_jobs`
   cascades off `jobs.fingerprint`, so purging ~2,700 rows would have taken every
   bookmark on them with it. `0029` fixed the same hole in `prune_expired_jobs`;
   `0039` mirrors it here, on both the delete and the dry-run count.

### Drift control and the two boundaries `0038` closed

The predicate lives in two places for the third time, and was **verified, not
asserted**: an 80,000-case differential test over the input matrix (worldwide ×
regions × countries × timezones × remoteness × visa × job-country × strict/lenient)
ran both implementations on a scratch Postgres — **0 mismatches**, catching a real
`''`-vs-`NULL` divergence. `0037` also **drops** the old 9-arg
`audience_verdict_of` rather than leaving an overload that would keep answering
`eligible` for every sponsored row.

⚠ **A differential matrix only covers the values you varied.** That run varied the
space character and concluded whitespace was handled; it never tried a tab. Both
defects `0038` closed were found by review, not by the harness — so when a
differential test finds a bug in a normalization step, re-derive the **whole
equivalence class**. Both have the same shape: **TS validates an input the SQL
mirror does not**, so a value that is *impossible* in TS is merely *wrong* in SQL,
and "wrong" means a whole route silently going `ineligible`.

1. **The destructive-parameter guard checked emptiness, not shape.** `'{NULL}'` and
   a lower-case `'{ca,fr,…}'` both pass `0037`'s non-empty check and both mark every
   sponsored row `ineligible`. `config.ts` can produce neither, so the only
   reachable path is a **human typing the runbook call in the SQL editor** —
   precisely the audience `0037` addressed with prose. Per the
   `expire_stale_jobs(p_days < 1)` precedent that must RAISE, so `0038` validates
   shape via `assert_token_list()` (`p_timezones` stays unguarded — a soft fallback
   narrows nothing destructively).
2. **`btrim(text)` strips spaces only; JS `.trim()` strips all of ECMA-262
   WhiteSpace + LineTerminator** — **8 of 9 forms diverged** on the scratch cluster.
   Closed at both ends: `audience_verdict_of` passes the full JS whitespace set to
   `btrim` (the `ws` constant, pinned against the TS list in `evaluate.test.ts`),
   and `JobLocationSchema.country` is pinned to `/^[A-Z]{2}$/`-or-`null` — `country`
   stopped being descriptive metadata the moment the gate read it, so a dirty value
   must die at validation (the pipeline re-ingests every run; a wrong verdict never
   heals). `jobs_country_iso2_chk` (`NOT VALID`) backstops writers that bypass zod.

Full reproductions, the scratch-cluster transcripts and the promote-the-CHECK query
live in `0038`'s header — read it before touching either function.

---

## 4e. Out-of-scope country gate — *the unclaimed rows* (Decision 13)

`0037` bounded the relocation route by the job's country. It reads `jobs.country`
on **one** branch — `visa='sponsored' AND NOT remote` — so every *other* route
ignored the column. Meanwhile RLS serves `status='active' AND audience_verdict <>
'ineligible'`, which means **`unknown` is served**. A listing that said nothing
about who may take it therefore reached the board no matter where it sat.

**Audited 2026-08-19**, live 6-source corpus, 9,247 fetched / 2,571 served:

| | rows | of served |
|---|---|---|
| verdict `unknown` (kept by design, shown by RLS) | 1,364 | 53.0% |
| physically in the **US** | **761** | **29.6%** |
| └ `ats` — *all 751 already had `country='US'` stored* | 751 | |
| └ `remoteok` | 10 | |

The country was on the row, resolved by the `0037` gazetteer, and nothing read it.

### The rule

At each point the predicate was about to answer `unknown`, ask one more question:

```
if verdict would be 'unknown'
   ∧ countryGate ∧ is_remote ≠ 'remote' ∧ country ≠ null
      → country ∈ AUDIENCE_SERVE_COUNTRIES ? unknown : ineligible
```

`AUDIENCE_SERVE_COUNTRIES` defaults to `AUDIENCE_COUNTRIES ∪ AUDIENCE_SPONSOR_COUNTRIES`
— **derived, not a third hand-kept list**: those are exactly the places a candidate
can work from, either already living there or relocated there by `0037`'s route.

**Two guards, and both matter.** *(1)* It fires only on the `unknown` **exits** —
the verdicts we were about to hand back as "we cannot tell". Anything the rule can
actually answer returned above, so the gate only sharpens a **non**-answer; it can
never overturn an answer. *(2)* It fires only where the candidate must **be** there
(`is_remote ≠ 'remote'`, the same guard §4d uses). A remote role is worked from
where the candidate already lives, so its label is the **employer's address** —
judging "Remote / New York, NY" by `US` is exactly the §4d category error.

It only ever **narrows**: sitting in France cannot promote anything. An unresolved
country stays `unknown` — absence of a place is not evidence of being out of
scope, and it is recoverable by a gazetteer fix + recompute, which a row dropped by
the ingest gate is not (§4b, one-way lean).

### The other half: a remote label that names a country

Guard 2 leaves a real case unhandled — **"Remote - US" is a residency restriction**,
not an office address. That belongs on the **candidate** axis, so
`buildAtsEligibility` now reads it there: when a role is remote **and** its label
itself says remote **and** resolves to a country, that country becomes
`eligibility.countries` and the ordinary geo-lock rule closes it. Both halves of
the condition are load-bearing — a bare `"New York, NY"` on a remote role is an
address and is deliberately **not** read as a restriction.

The posting-specific label **overrides** the curated company claim: "we hire across
EMEA" is a generalisation, "Remote - US" is specific to *this* req. Unioning them
would leave `EMEA` in place and keep serving a US-only req to the audience.

Live: **904 of 5,016 `ats` rows** carry such a label (US 469, FR 62, GB 54, CA 52,
DE 47), of which **485** had no region claim and **400** overrode an `EMEA` one.
**None are on the sponsored route** (0 of 3,010) — §4d is untouched.

### Measured

| | before | after |
|---|---|---|
| served (`verdict <> 'ineligible'`) | 2,571 | **1,338** |
| └ physically US | 761 (29.6%) | **190 (14.2%)** |
| `remoteok` city-label leaks | 10 | **0** |

The **190 residual are deliberate**: all remote, all bare office-address labels,
all making no openness claim. Per guard 2 we do not judge those by the employer's
country. Closing them further needs a *fact*, not a policy — e.g. curating
`AtsCompany.eligibility` for the employers concerned.

**Also fixed:** `classifyLabels` maps only country/region *names* and drops the
rest, so a board stating its restriction as a **city** ("Boston", "Redwood City")
produced no facts at all and scored `unknown`. `buildRemoteBoardEligibility` now
falls back to `src/location/`'s gazetteer — but only as a **second pass**, when the
dictionary found nothing, so an authoritative label is never second-guessed. This
recovers meaning in both directions ("Casablanca" → `MA`, correctly open).

**Known gap, pinned not fixed** (`build.test.ts`): two-letter aliases (`us`, `uk`)
live in the *location* alias table, not `vocab.ts`, so `"US / Canada"` reads as
**Canada-only**. §4d records fixing this exact bug for the *physical* resolver on
2026-08-15; the *candidate* vocabulary still has it. No serving impact for the
Maghreb audience (both out of scope either way) — but it would matter on an
audience change, which is the whole point of storing audience-independent facts.

### Applying it — order matters

Migration `0040`. `jobs.country` is already back-filled, so unlike `0037` this
needs no back-fill — but the label rule reaches stored rows **only through a
fetch**. Runbook and spot-checks are in `0040`'s header:

1. Apply `0040` — pure DDL, moves no row.
2. One `fetch:all` with **`INGEST_ELIGIBILITY_FILTER=off`**, then read the census
   query. Rows judged ineligible with the gate **on** are dropped before the write
   and no recompute brings them back.
3. `recompute_audience_verdict(…, serve_countries, true)` **in the SQL editor**
   (as an RPC it inherits the `statement_timeout` that returned `57014` on
   2026-08-15).
4. Purge separately — `prune_ineligible_jobs(false)` counts, `(true)` deletes;
   `0039` keeps saved rows.

`AUDIENCE_COUNTRY_GATE=false` reproduces pre-§4e verdicts exactly, on both sides.

---

## 4f. Canada Job Bank — the foreign-candidate feed (Decision 14)

The relocation route (§4c/§4d) was sourced entirely from **curation**: `ats`'s
per-employer `visaSponsor` assertions plus Arbeitnow's `?visa_sponsorship=true`
view. Both are tech-sector and both are *company-level* claims. Job Bank's
`fglo=1` view is a different kind of signal — **per posting, made by the
employer**: "will consider candidates with or without a valid Canadian work
permit." Canada is already an `AUDIENCE_SPONSOR_COUNTRIES` member, so §4d passes
these rows without any change to the rule.

**Measured 2026-08-24** (live endpoint):

| | |
|---|---|
| foreign-candidate postings live (`fglo=1`) | **7,861** |
| new per day (7-day window / 7) | **~120** |
| in the Atom feed's window (rolling 48h) | 69–75 |
| entries in one feed response, unfiltered | **100** (the hard ceiling) |
| composition | trades, hospitality, care, transport, some professional — *not* tech |

### The route we take, and the two we rejected

**Taken: the Atom feed at `fglo=1`.** One request per run returns the whole 48h
window as structured XML. At 8-hourly `fetch:all` nothing is missed, and the
inflow (~35–75/run) accumulates rather than arriving as a 7,861-row dump — which
is what the client asked for: Canadian inventory that does not swamp the board.

**Rejected: the monthly open-data CSV** (the route this source *used* to take,
parked since 2026-06). Re-verified on the July 2026 file: 65 columns with **no
employer, no description, no posting URL and no visa signal**, ids that share no
key with the live site's, and synthesized posting URLs that return **HTTP 410**.
It is domestic listing *metadata* — structurally unable to serve this audience,
so it was deleted rather than parked (the §9-4 test: parking is for sources that
might earn their way back on the numbers).

**Rejected for now: sweeping all 7,861 via HTML search.** `rows`/`page`-size
parameters are ignored (25 results/page → ~315 pages at `Crawl-delay: 5` ≈ 26
min/run), and it means parsing search markup rather than a published feed. The
feed reaches the same inventory over time at 1/315th the request cost. If the
backlog is ever wanted, the clean answer is Job Bank's **partner XML feed**
(`jobbank.gc.ca/partners`), not a bigger scrape.

### Mechanics worth knowing

- **Saturation is detected, not assumed.** A response at exactly
  `FEED_MAX_ENTRIES` (100) was truncated, so that query is re-fetched sharded by
  province (`fprov`), each shard far below the ceiling. Normal runs stay at one
  request; the fan-out only arms itself when the data says it must.
- **`searchstring` is the only mix lever.** NOC/TEER parameters are ignored by
  the endpoint (verified: identical result counts), so `JOBBANK_QUERIES` shapes
  the intake if the client ever wants to steer it. Empty = everything.
- **`is_remote` is `null`, deliberately.** The telework flag and the description
  live only on the posting page; fetching one page per posting would be ~75
  extra requests per run at a 5s crawl delay. Unknown is stored as unknown.
- **Politeness is code, not etiquette.** `robots.txt` publishes `Crawl-delay: 5`
  and the site rejects unidentified clients, so the delay is enforced between
  requests and `JOBBANK_USER_AGENT` is sent. The endpoint host is a module
  constant, not config — a configurable host on a process holding the
  service-role key is an SSRF primitive.
- **English feed only.** The French endpoint's path could not be verified
  (guessed paths 404), so it is not shipped. Both languages would also need a
  dedup strategy: the same job number in two languages is one job.

### Why this source needed a per-source staleness window

The feed is a rolling **48-hour** view of postings that stay open for **weeks**
(7,861 live ÷ ~120/day ≈ 65 days of inventory). A row therefore stops appearing
about two days after it is posted. Under the shared `EXPIRY_STALE_DAYS=3` window
every Job Bank job would be expired ~5 days after ingest while the employer is
still hiring — the board would show a permanently truncated slice of a live
source. Raising the global window instead would slacken the sweep for the
windowed remote boards, where a tight window is exactly what catches a source
going quiet.

So `expire_stale_jobs` gained `p_overrides jsonb` (migration `0041`,
`EXPIRY_STALE_DAYS_BY_SOURCE`, default `job_bank:30`). Resolution happens **per
row inside one UPDATE** — a default pass followed by per-source passes would
expire the long-window rows before their own pass ever ran, which is the bug the
feature exists to prevent, and `staleWindows.test.ts` pins exactly that.

Verified live on 2026-08-24: 74 fetched → 74 valid → **74/74 `eligible`**;
re-run idempotent (0 new, 74 updated); aged to 10d → 0 expired, aged to 40d →
74 expired.

---

## 5. Scheduling (split by where each job can run)

- **`fetch:all` every 8h** → GitHub Actions (`fetch-jobs.yml`, `0 */8 * * *`). A
  Node program making outbound API calls, so it runs off-DB.
- **`notify:users` daily** → GitHub Actions (`notify.yml`, `0 9 * * *`), its own
  workflow so a digest failure never fails ingestion (skipped until
  `RESEND_API_KEY` is set).
- **`prune_expired_jobs(30)` nightly** → Supabase pg_cron (`0006`, `17 3 * * *`
  UTC). Pure SQL housekeeping, intentionally **not** in the pipeline. It skips jobs
  still referenced by `saved_jobs` (`0029` — the FK cascades, so pruning a
  bookmarked job would destroy the bookmark) and no longer touches notification
  history (`0030` drops the `job_fingerprint` cascade FK and snapshots
  `title`/`source_url` at log time), so the append-only send-log outlives its job
  and the matcher's `status='sent'` dedup net stays intact.
- **Staleness sweep** at the end of every healthy `fetch:all`.
- **`probe:ats` weekly** (`probe-ats.yml`) — re-validates the curated ATS slugs,
  store-less and secret-less, because a per-employer curated assertion rots
  silently inside a normal fetch.

**Dead-man's-switch:** `fetch:all` exits **non-zero** (failing the Actions job) when
a run leaves the DB stale while looking successful — every source errored, or
sources ran but wrote nothing (`< HEALTHCHECK_MIN_WRITTEN`, the silent API-change
case). A partial failure logs `degraded:` + one `::warning::` per errored source but
exits 0. The sweep is gated on the same verdict, so a write-nothing run never
expires live jobs.

**Run-history (observability substrate).** Those checks are **absolute** — blind to
"Himalayas wrote 40% fewer jobs than last week". `fetch:all` persists **one row per
source per run** to `ingestion_runs` (`0012`) via `record_ingestion_runs`: counts,
`duration_ms`, a shared `run_id`. The write is **best-effort** (gated by
`INGESTION_RUN_HISTORY`, try/catch — logging never fails the fetch) and records
**bad runs too**, since it runs before the health gate exits; the local store
mirrors it to `ingestion-runs.jsonl`, and read is admin-only via RLS. This is the
foundation for the two things **not yet built**: a relative-drop / week-over-week
check, and an admin dashboard. For a quick look now, `inspect:store` reports
per-source total/active/expired + latest `last_seen_at` through
`JobStore.summarize()`, so it works against **either backend** (Supabase via the
`store_summary()` RPC, `0016` — the pipeline never touches `jobs` directly).

> **Remotive cadence:** ToS caps polling at ~4×/day and data is ~24h delayed. 8h
> (3×/day) keeps headroom; don't drop below it without pulling `remotive` into its
> own daily job.

---

## 6. Notifications (built)

A **backend automation problem, not a webapp problem** — the app only sets
preferences and shows history. `npm run notify:users` (gated on `RESEND_API_KEY`):
find new jobs → match to profiles → **one digest email per user** via Resend → log
each (user, job) to `notifications`.

- **Matching is SQL** (`match_new_jobs`, `0007`, latest redefinition `0031`), so
  `src/notify/` is pure plumbing and source-agnostic. Domain `keyword`s are OR'd
  against `jobs.search` (a `'simple'` tsvector over title+company+category+
  description). Two corrections in `0031` fixed an **over-broad matcher** (a
  data-science user was emailed "Account Executive", "Copy Editor"):
  - **Curated per-domain keywords.** The `0002` seed lists mixed bare cross-domain
    tokens (`analytics`, `sql`, `tableau`) with real field signals; **95% (458/480)**
    of one user's matches came only from those generics. `0031` re-seeds every domain
    to discriminating signals only. **The keyword lists are the tuning surface.**
  - **Phrase matching.** `plainto_tsquery` → **`phraseto_tsquery`**, so a multi-word
    keyword requires adjacency ("data engineer" 414→11 matches) while single-word
    keywords are unaffected. Net: **514 → ~90 (~82% cut)**, false positives gone.
  - **Still over the full `search` tsvector, by design.** Narrowing to the title
    needs a generated column / expression index = a **table rewrite + duplicate
    storage** on the free tier (the reason `raw_json` is absent too). If residual
    leakage is ever material, the next lever is a title-scoped expression match or a
    `ts_rank` threshold — *not* a new column.
  - A job also passes the location rule when `is_remote='remote'` (remote jobs have
    NULL city/country, so a literal ILIKE rule would exclude them all), and the jobs
    join requires `audience_verdict <> 'ineligible'` (`0021`) — defense in depth,
    else that remote clause would email out-of-scope rows in the serving set.
- **Worker → DB only through `SECURITY DEFINER` RPCs**; Resend via its plain HTTP
  API (no new dependency).
- **Watermark = the DB clock** (`worker_state`, Decision 3): window
  `[since, cutoff)`, so jobs inserted mid-run fall into the next window; the
  `(user, job, channel)` unique index is the double-send net. **Crash-safe:** send →
  log per user, watermark advances only after all users. The dedup anti-join
  suppresses only `status='sent'` rows (`0022`), so a `failed` attempt doesn't block
  a re-send, and `log_notifications` upserts `failed`→`sent` (`0023`, never
  downgrading) so audit table and dedup net stay truthful.
- **Email** (`notify/email.ts`): French, personalized greeting (`full_name`,
  `0017`), per-job posted-date + location, CTA + `List-Unsubscribe` (both need
  `NOTIFY_APP_URL`). Text HTML-escaped, links forced `https` (RemoteOK dofollow).
  The Resend `Idempotency-Key` is a **hash of the exact request body**, so identical
  digests dedupe while a re-windowed, larger digest gets a new key and SENDS —
  making Resend's 409 structurally impossible. (Keying on the window `since` caused
  a prod 409: the held window's body grew while the key stayed fixed.)
- **Failure handling:** a failed digest is logged `failed` and the run exits
  non-zero. A **whole-run** outage (`sent===0 && failed>0`) **holds** the watermark
  so the window retries next run; a **partial** failure still advances, because
  re-windowing would re-email the users who already got their digest.

**Left to do:** set a verified-domain `NOTIFY_FROM_EMAIL` before launch (the sandbox
sender only reaches the Resend account owner); re-validate after any keyword edit
with `npm run diagnose:notify-match` (read-only — anon key for table reads, since
`service_role` has no table `SELECT` here); smoke test with
`NOTIFY_DRY_RUN=1 npm run notify:users`.

---

## 7. Security

> This section is the **design rationale**. The live, per-session security
> checklist — what's secured, what's open, and the session log — lives in
> [SECURITY.md](SECURITY.md). Update that file when security posture changes.

**Pipeline / DB (done)**
- **Two-key model:** pipeline writes with the **service-role** key (server-side,
  bypasses RLS); browsers get the **anon** key only.
- **RLS everywhere:** `jobs` — anon/auth `SELECT` **active *and* audience-eligible
  rows only** (`status='active' and audience_verdict<>'ineligible'`, `0028`, the
  same predicate as `jobs_audience_active_idx`), no writes;
  `profiles`/`saved_jobs`/`notifications` — own rows only, admins read all;
  `worker_state` deny-all (`0014`).
- **Writes locked down:** all write/maintenance RPCs are `SECURITY DEFINER`,
  `REVOKE`d from public, `GRANT`ed only to `service_role`.
- **No escalation:** the `profiles` UPDATE policy pins `role` in `WITH CHECK` via
  the `SECURITY DEFINER role_of()` helper.

**Web-app obligations (must implement).** Treat all job text as untrusted —
`stripHtml` is best-effort, **not** a sanitizer, so render `title`/`company`/
`description` as text, never `dangerouslySetInnerHTML`. Validate outbound links:
enforce `https:` on `source_url` (reject `javascript:`/`data:`) and add
`rel="noopener noreferrer nofollow"` — **except RemoteOK**, which requires a
**dofollow** backlink. Anon key in the browser, service-role only server-side.

**Source compliance (product constraint).** Jobicy, Remotive and RemoteOK forbid
re-syndication and require **attribution** (RemoteOK: dofollow backlink + credit).
The pipeline keeps `source_name` + `source_url` on every job so the UI can honor it.

---

## 8. Performance & scalability

Built lean for the free tier; the bottlenecks are understood, not accidental.

- **Reads are index-backed.** Partial indexes on `status='active'` (`posted_date`,
  `is_remote`, `country`) + GIN on the `search` tsvector. The common UI query never
  scans the table.
- **Data changes only every ~8h** → the read side is highly cacheable (ISR / edge /
  `stale-while-revalidate`). Design the app around this.
- **Writes are batched** (~500 rows/RPC call). **Table stays bounded** — sweep
  expires at 3 days, prune hard-deletes at 30.
- **Known ceiling — the notification matcher.** `match_new_jobs` evaluates a
  per-keyword tsquery for each (profile × candidate-job) pair, so the GIN index
  isn't used. Fine now (tens of users, hundreds of new jobs/run); at ~1k users ×
  ~2k new jobs/run it's seconds, and the fix is to invert the query (per new job,
  find matching domains via the index, then fan to users) — a rewrite behind the
  same RPC, not an architecture change.
- **Test coverage gap:** saved real-payload fixtures per source. Normalizers are
  unit-tested, but a quiet upstream API shape-change is the likeliest silent break.

---

## 9. Key decisions

1. **Expiry vs fetch window → complete-set per-run expiry *plus* a staleness sweep
   for windowed sources** (§4). Avoids flapping live jobs while still catching
   vanished ones.
2. **Per-source scope → tight remote filter, then fetch everything in scope.** The
   filter is the budget; yield tracked via `npm run bakeoff` to keep only additive
   sources.
3. **"New jobs" for notifications → watermark on `first_seen_at`**, dedup index as
   safety net (§6). Restart-safe; a successfully-sent (user, job) never re-notifies,
   while a `failed` attempt stays eligible for a re-send.
4. **Parked, not deleted — unless the source can never serve the audience.**
   `job_bank` was parked on those grounds (81%+ on-site, no visa signal in the
   open-data CSV) and **re-activated 2026-08-24 on a different route** — the
   `fglo=1` feed, which does carry a per-posting visa signal (§4f). That is the
   rule working as intended: the source earned its way back on the numbers, and
   the dead CSV *transport* was deleted while the source itself stayed registered. **`france_travail` and
   `adzuna` were removed outright (2026-07-14):** parking assumes a source might
   earn its way back, and these cannot — neither exposes a visa signal, and France
   Travail's inventory *presupposes the candidate is already in France with a
   residence permit*, the exact precondition our audience lacks, so its listings are
   structurally unreachable rather than merely low-yield. Both had zero rows at
   deletion; `0001`'s `jobs_source_name_chk` still permits the names (forward-only
   rule) and a permitted-but-unused value is inert. **Re-adding either means
   rebuilding the fetcher from git history — that is the intended cost.**
10. **Candidate eligibility = stored facts + a config audience + a verdict** (§4b).
   The restriction is captured as audience-independent facts, never flattened into
   physical `location`; the rule lives once in TS (canonical) and is mirrored in SQL
   only to recompute verdicts on an audience change without re-ingest. The ingest
   gate is off by default and only ever drops confident `ineligible`; the local
   store keeps the full archive regardless.
11. **Visa-sponsored + region-open sourcing = re-activate, curate, measure** (§4c).
   Both extra routes come from re-enabling parked sources, driven by curation in
   `ats/companies.ts` + Arbeitnow's server-side filter. Yield is judged by eligible
   count, not raw volume.
12. **The relocation route is bounded by DESTINATION, expressed as the verdict**
   (§4d). Two choices carry the design. **(a) Express it as `audience_verdict`,**
   not a new column or a UI filter: `audience_verdict <> 'ineligible'` is *already*
   the gate in four independent places — RLS (`0028`), the partial index (`0015`),
   the ingest gate, the notification matcher (`0021`) — so routing the country
   constraint through the verdict enforces it in all four **for free**. A UI-side
   `WHERE country IN (…)` would be *cosmetic*: the board is a public PostgREST
   endpoint holding the anon key, so a filter that isn't in RLS is not a filter.
   **(b) The two axes stay separate:** `eligibility.*` answers *who may take the
   job*, `location.country` *where it sits*, and the gate consults the latter **only**
   on the sponsored branch. Folding destination into `eligibility.countries` would
   have re-created exactly the conflation §4b exists to prevent.
14. **Canada Job Bank is sourced from the foreign-candidate FEED, metered, not the
   whole board** (§4f). Three choices carry it. **(a) The signal beats the volume:**
   `fglo=1` is a per-posting, employer-made declaration that a candidate needs no
   existing work permit — a stronger fact than the company-level `visaSponsor`
   curation §4c relies on, and the reason this source re-activates on a route that
   has nothing to do with the open-data CSV it was parked for (no employer, no visa
   column, 410 URLs — deleted, not parked, per the §9-4 test). **(b) The 48h feed
   IS the ingest strategy,** not a limitation worked around: at 8-hourly fetches it
   misses nothing, costs one request, and lets ~120/day accumulate instead of
   dumping 7,861 rows of trades and hospitality onto the board at once. Sweeping the
   backlog would mean ~315 paginated HTML requests per run; if it is ever wanted,
   the answer is the partner XML feed, not a bigger scrape. **(c) A source may own
   its staleness window.** The shared 3-day sweep assumes every source re-sees its
   inventory at a similar rate; a 48h window over 65 days of inventory breaks that,
   so `expire_stale_jobs` takes per-source overrides (`0041`) resolved **per row in
   one statement** — sequencing a default pass before per-source passes would
   expire exactly the rows the override protects.

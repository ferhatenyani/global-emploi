# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repo shape

Monorepo with two largely independent halves that share **one canonical job schema** (`src/types.ts`, re-exported as `@jobmarket/types`):

- **Ingestion pipeline** — `src/` (plain TS/Node, run via `tsx`, npm-managed).
- **Frontend** — `apps/web` (port 3000) + `apps/admin` (port 3001), Next.js 14 / React 18 / Tailwind, pnpm workspace with `packages/{types,ui,mock}`.
- **Database** — `supabase/migrations/0001…0041` (`0001`–`0039` applied to the live DB as of 2026-08-15; **`0040` and `0041` are written but NOT applied** — see the ARCHITECTURE.md status table; add forward-only migrations, never edit an applied one). `0037`–`0039` armed the sponsored-destination gate but changed no data — the rollout that follows them is **mid-flight**, and §4d of ARCHITECTURE.md tracks exactly which step it is parked on. Read it before running any recompute or purge.

The two halves use **different package managers**: the pipeline is `npm install` at the repo root; the apps require `pnpm install` (pnpm workspace declared in `pnpm-workspace.yaml`). Don't cross them.

## Common commands

Pipeline (run from repo root with npm):

```bash
npm run fetch:all              # active sources, error-isolated (one failing won't stop others)
npm run fetch:<source>         # remotive | remoteok | himalayas | jobicy | jobbank | arbeitnow | ats
npm run sweep:stale            # nightly staleness sweep (EXPIRY_STALE_DAYS + per-source overrides)
npm run inspect:store          # print summary of the local JSON store
npm run typecheck:pipeline     # tsc -p tsconfig.json --noEmit (pipeline only)
```

Apps (pnpm workspace):

```bash
pnpm install
pnpm dev:web                   # http://localhost:3000
pnpm dev:admin                 # http://localhost:3001
pnpm typecheck                 # all workspace packages in parallel
pnpm lint                      # all workspace packages
pnpm build                     # both apps
```

Tests are `vitest` (`npx vitest run`, 35 files / 466 tests): every active source's normalizer, the eligibility rule + sponsored-gate contract, the location resolver, salary/http/html utils, config. The remaining gap is saved real-payload fixtures per source — see [ARCHITECTURE.md](ARCHITECTURE.md) §8.

## Architecture (the parts that need multiple files to grasp)

### Snapshot + reconcile, not "scrape and dump"

Per source, every run does: `checkConfig → fetch → normalize → zod-validate → upsert → expire-missing`. The DB is made to match what the source lists *now*. Three invariants make this safe to repeat / safe to fail:

1. **Fingerprint** = `sha1(source_name + ':' + external_id)` — same job re-seen = same row, upserts idempotent.
2. **Lifecycle fields are owned by the store layer**, not fetchers: `first_seen_at` (immutable), `last_seen_at` (bumped each run), `status` (`active`/`expired`), `expired_at`. A normalizer must never touch these.
3. **A failed fetch can never wipe a source** — `expire_missing_jobs` is a no-op on an empty seen-list, and `runSource` wraps each source in `try/catch` + `Promise.allSettled`.

### Two seams: `SourceFetcher` and `JobStore`

The pipeline depends only on these two interfaces. Both halves of the architecture exist to keep these seams clean:

- **`SourceFetcher`** (`src/sources/types.ts`) — uniform per-source contract. Adding a source = one folder under `src/sources/<name>/` + an entry in `SOURCES` (`src/sources/index.ts`). `ACTIVE_SOURCE_NAMES` is the *separate* list that `fetch:all` actually runs; inactive sources stay registered (still runnable via `npm run fetch:<source>`) — **park, don't delete**. The exception is a source that is *structurally* incapable of serving the audience: `france_travail` and `adzuna` were deleted outright (2026-07-14) because neither exposes a visa signal and France Travail's postings presuppose you already hold a French residence permit. Parking is for sources that might earn their way back on the numbers; deletion is for ones that never can.
- **`JobStore`** (`src/store/JobStore.ts`) — persistence interface. `createJobStore()` (`src/store/index.ts`) picks `LocalJsonJobStore` (default, file-based dev store) or `SupabaseJobStore` (RPC-pure over `fetch`, no SDK) based on `JOB_STORE` env. Swapping persistence is one factory line.

### Complete-set vs windowed sources (Decision 1B+C)

Sources declare `fetchesCompleteSet: boolean`. Complete-set sources (`remotive`, `remoteok`) use per-run `markMissingAndExpire` — accurate because the seen-list is the whole source. Windowed sources (`himalayas`, `jobicy`, `job_bank` — pull a *freshest window* of a much bigger board) set `false`, **skip** per-run expiry (would flap live jobs every cycle), and rely on the nightly staleness sweep (`expire_stale_jobs` / `sweep:stale`) that expires anything not re-seen within `EXPIRY_STALE_DAYS` (default 3). A source whose fetch window is far narrower than its postings' lifetime gets its own window via `EXPIRY_STALE_DAYS_BY_SOURCE` (`job_bank:30` — a 48h feed over postings that stay open for weeks; ARCHITECTURE.md §4f). The sweep is also the global net for a source going quiet. Don't enable per-run expiry on a windowed source.

### Canonical schema is the contract between halves

`src/types.ts` defines `CanonicalJob` / `StoredJob` (zod). `@jobmarket/types` re-exports it so the apps can't drift. Normalizer real-world quirks already baked in: Job Bank publishes no description or telework flag in its feed (so `description` is composed from the fields it does carry and `is_remote` stays `null` rather than being guessed — §4f); HTML is stripped to plain text via `util/html.ts` — **`stripHtml` is not a security sanitizer**, render as text only on the UI side.

**Candidate eligibility** (`CanonicalJob.eligibility`, ARCHITECTURE.md §4b) is *who may take the job*, kept strictly separate from physical `location`. Normalizers must populate it via `src/eligibility/` (`buildRemoteBoardEligibility` for the remote boards; `UNKNOWN_ELIGIBILITY` for the dormant ones) and **must not** put candidate restrictions back into `location.region/country`. The label→token dictionary (`vocab.ts`) is the long-tail asset; the decision rule (`evaluateEligibility`) is canonical in TS, the audience is config (`AUDIENCE_*`, default Maghreb), and the SQL mirror in `0009` exists only to recompute verdicts on an audience change.

### Database & security model

> **Security work starts at [SECURITY.md](SECURITY.md)** — the standing guide for every security session (threat model, what's secured + where to verify it, open items, session log). Read it before, and update it after, any security-related change.

- **Service-role key writes, anon/auth read.** The pipeline holds the service role key (`SUPABASE_SERVICE_ROLE_KEY`) — never put it in a client bundle. Browsers get the anon key.
- All write/maintenance RPCs (`upsert_jobs`, `expire_missing_jobs`, `expire_stale_jobs`, `prune_expired_jobs`, `recompute_audience_verdict`, `prune_ineligible_jobs`) are `SECURITY DEFINER`, `REVOKE`d from public, `GRANT`ed only to `service_role`.
- RLS: anon/auth may `SELECT` **active rows only** on `jobs`. `profiles`/`saved_jobs`/`notifications` are per-user (admins read all). `worker_state` has deny-all RLS (no policies; service_role bypasses it — migration `0014`). The `profiles` UPDATE policy pins `role` in `WITH CHECK` via the `SECURITY DEFINER role_of()` helper (migration `0014`) — users cannot self-promote.
- **No `raw_json` in Supabase** — too heavy for the free tier. Local store keeps the full payload.
- Migration `0005_grant_table_reads.sql` is the table-level `GRANT SELECT` that the apps need — an RLS policy alone leaves browser clients with `42501 permission denied`. Run it before wiring apps to Supabase.

### Frontend, today

Both apps read **live Supabase** by default via `apps/{web,admin}/lib/repos/*.real.ts`, exported through `lib/repos/index.ts`. The `@jobmarket/mock` package is still present as a **dev-only fallback**: flip `NEXT_PUBLIC_USE_MOCK_JOBS=true` (and the per-repo siblings for `USER`, `SOURCES`, `ACTIVITY`, `ADMIN`, `NOTIFICATIONS`) in `.env.local` to swap a specific repo back to seeded fixtures — useful when Supabase is down or you're working offline. The flags are gated on `NODE_ENV !== 'production'`, so a stray `true` in a prod build is statically eliminated at `next build`. Signatures are identical either way; call sites don't change.

Design: Apple-inspired, accent `#007AFF`, system font stack, mobile-first (verified to 320px, 44px tap targets, safe-area bottom nav), dark mode via `class="dark"` on `<html>`, French UI copy by default.

### Source compliance (must be honored on the UI side)

Jobicy, Remotive, and RemoteOK **forbid re-syndication to other aggregators** and **require attribution**. RemoteOK specifically requires a **dofollow** backlink (so the generic `rel="noopener noreferrer nofollow"` link-hardening rule has an exception for RemoteOK). The pipeline keeps `source_name` + `source_url` on every job so the board can honor this. Also: Remotive ToS caps polling at ~4×/day — `fetch:all` is scheduled every **8h** (`.github/workflows/fetch-jobs.yml`) for headroom.

### Scheduling split (where each job actually runs)

- **`fetch:all` every 8h** → GitHub Actions (`.github/workflows/fetch-jobs.yml`). It's a Node program making outbound API calls, so it runs off-DB; needs repo secrets `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`.
- **`prune_expired_jobs(30)` nightly** → Supabase scheduler / pg_cron (`supabase/migrations/0006_schedule_prune.sql`, `17 3 * * *` UTC). Pure SQL housekeeping, intentionally **not** in the pipeline.
- **Staleness sweep** runs at the end of every `fetch:all`.
- **`probe:ats` weekly** → GitHub Actions (`.github/workflows/probe-ats.yml`, `0 6 * * 1` UTC). Store-less, no secrets — re-validates the curated ATS slugs (`src/sources/ats/companies.ts`) and goes red on an unreachable or empty slug, because ATS eligibility is a per-employer curated assertion that rots silently in a normal `fetch:all`.

## Pointers

- [README.md](README.md) — quick start, canonical-schema summary, frontend monorepo intro.
- [ARCHITECTURE.md](ARCHITECTURE.md) — the canonical doc. Read the status table, §4b/§4c/§4d (eligibility, sourcing routes, the sponsored-destination gate + its apply runbook) and §9 (key decisions) before changing anything load-bearing. Section numbers are cited from source comments and migrations — don't renumber them.
- [SECURITY.md](SECURITY.md) — standing security guide: threat model, secured/open checklist, session log. The entry point for any security session.
- [src/store/JobStore.ts](src/store/JobStore.ts) — interface + Supabase swap checklist comment block.
- [src/sources/index.ts](src/sources/index.ts) — source registry + `ACTIVE_SOURCE_NAMES`.
- [supabase/migrations/](supabase/migrations/) — schema, RPCs, RLS, scheduled prune.

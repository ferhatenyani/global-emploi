/**
 * Central env-driven configuration. Loaded once. Everything reads from here so
 * there are no scattered `process.env` lookups. dotenv loads `.env` if present;
 * in the future Next.js/Supabase app, env is provided by the platform instead
 * and this still works unchanged.
 */
import 'dotenv/config';
import { SOURCE_NAMES, type SourceName } from './types';

function str(key: string, fallback = ''): string {
  const v = process.env[key];
  return v === undefined || v === '' ? fallback : v;
}
function num(key: string, fallback: number): number {
  const v = process.env[key];
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
/**
 * Guard a numeric config that must be a finite number >= 1. Throws at module
 * load (= process startup) so a misconfig crashes loudly instead of silently
 * doing damage downstream — same fail-loud stance as the store constructors.
 */
function requirePositive(key: string, value: number): number {
  const raw = process.env[key];
  // num() silently falls back on a non-numeric env, which would mask a typo like
  // EXPIRY_STALE_DAYS=abc — so reject a set-but-unparseable value explicitly here,
  // then enforce the finite-and->=1 floor on the resolved number.
  if (raw !== undefined && raw !== '' && !Number.isFinite(Number(raw))) {
    throw new Error(`config: ${key} must be a finite number >= 1 (got ${raw}).`);
  }
  if (!Number.isFinite(value) || value < 1) {
    throw new Error(`config: ${key} must be a finite number >= 1 (got ${raw}).`);
  }
  return value;
}
function list(key: string, fallback: string[]): string[] {
  const v = process.env[key];
  if (!v) return fallback;
  return v
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
/** Like `list`, but UPPERCASES — for token vocabularies (ISO-2, REGION_TOKENS). */
function upperList(key: string, fallback: string[]): string[] {
  const v = process.env[key];
  if (!v) return fallback;
  return v
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}
/**
 * Guard a list that must be non-empty and ISO 3166-1 alpha-2 shaped. Throws at
 * module load (= process startup), same fail-loud stance as requirePositive:
 * a typo'd or emptied country list silently changes WHICH JOBS ARE SERVED, and
 * for the sponsor gate an empty list would make every visa-sponsored job
 * ineligible — i.e. quietly delete the entire relocation route once the ingest
 * gate is on. That must crash, not degrade.
 */
function requireIso2List(key: string, value: string[]): string[] {
  if (value.length === 0) {
    throw new Error(`config: ${key} must list at least one ISO 3166-1 alpha-2 country code.`);
  }
  const bad = value.filter((c) => !/^[A-Z]{2}$/.test(c));
  if (bad.length > 0) {
    throw new Error(
      `config: ${key} must be ISO 3166-1 alpha-2 codes (two letters); got ${bad.join(', ')}.`,
    );
  }
  return value;
}
/** Parse a comma-separated list of ints — for numeric vocabularies (UTC offsets). */
function intList(key: string, fallback: number[]): number[] {
  const v = process.env[key];
  if (!v) return fallback;
  const parsed = v
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n));
  return parsed.length ? parsed : fallback;
}
function bool(key: string, fallback = false): boolean {
  const v = process.env[key];
  if (v === undefined || v === '') return fallback;
  const s = v.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(s)) return true;
  if (['0', 'false', 'no', 'off'].includes(s)) return false;
  // Fail LOUD on anything else. The old behaviour quietly read every unknown
  // value (`enabled`, `y`, `2`, a typo'd `treu`) as FALSE — dangerous on a
  // destructive flag like INGEST_ELIGIBILITY_FILTER, where "off" silently keeps
  // ineligible rows the operator meant to drop. A typo should crash, not flip.
  throw new Error(
    `config: ${key} must be a boolean (1/true/yes/on or 0/false/no/off); got "${v}".`,
  );
}

/**
 * Resolve JOB_STORE to a known store kind. Validated (not an unchecked cast):
 * a typo like JOB_STORE=supabse must crash at startup, because the old cast fell
 * through to the LOCAL JSON store — so a misconfigured prod deploy would write
 * to a file nothing serves while looking healthy. Same fail-loud stance as the
 * store constructors. Read once here; runHistory's default reuses the result.
 */
function storeKind(): 'local' | 'supabase' {
  const v = str('JOB_STORE', 'local').trim().toLowerCase();
  if (v === 'local' || v === 'supabase') return v;
  throw new Error(`config: JOB_STORE must be 'local' or 'supabase'; got "${process.env.JOB_STORE}".`);
}
const STORE_KIND = storeKind();

/**
 * Per-source staleness windows, parsed from `EXPIRY_STALE_DAYS_BY_SOURCE`
 * ("job_bank:30,ats:7"). Exported so the parsing rules are unit-testable
 * without reloading the whole config module.
 *
 * Source NAMES are validated here and window VALUES are validated again in SQL
 * (migration 0041): a typo'd name must crash at startup, because silently
 * ignoring it would leave that source on the shared default — the exact failure
 * the override exists to prevent, and an invisible one.
 */
export function parseStaleDaysBySource(raw: string): Readonly<Partial<Record<SourceName, number>>> {
  const out: Partial<Record<SourceName, number>> = {};
  for (const part of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
    const bits = part.split(':').map((s) => s.trim());
    const [name, value] = bits;
    if (bits.length !== 2 || !name || !value) {
      throw new Error(
        `config: EXPIRY_STALE_DAYS_BY_SOURCE entries must be "<source>:<days>"; got "${part}".`,
      );
    }
    if (!(SOURCE_NAMES as readonly string[]).includes(name)) {
      throw new Error(
        `config: EXPIRY_STALE_DAYS_BY_SOURCE names an unknown source "${name}" ` +
          `(known: ${SOURCE_NAMES.join(', ')}).`,
      );
    }
    const days = Number(value);
    if (!Number.isInteger(days) || days < 1) {
      throw new Error(
        `config: EXPIRY_STALE_DAYS_BY_SOURCE window for "${name}" must be a whole ` +
          `number of days >= 1 (got "${value}").`,
      );
    }
    out[name as SourceName] = days;
  }
  return Object.freeze(out);
}

/**
 * `job_bank` ships with a 30-day window because its feed is a rolling ~48h view
 * of a board whose postings stay open for weeks: on the shared 3-day window
 * every Job Bank row would expire ~5 days after ingest while the employer is
 * still hiring. A source and its window belong together, so this default lives
 * with the code rather than in an operator's env file.
 */
const DEFAULT_STALE_DAYS_BY_SOURCE = 'job_bank:30';

/**
 * The audience country vocabularies, resolved BEFORE `config` so the serve-set
 * default can be DERIVED from the other two instead of being a third hand-kept
 * list that silently drifts out of sync with them. See ARCHITECTURE.md §4e.
 */
const AUDIENCE_COUNTRIES = upperList('AUDIENCE_COUNTRIES', ['DZ', 'MA', 'TN', 'LY', 'MR']);
const AUDIENCE_SPONSOR_COUNTRIES = requireIso2List(
  'AUDIENCE_SPONSOR_COUNTRIES',
  upperList('AUDIENCE_SPONSOR_COUNTRIES', ['CA', 'FR', 'IT', 'BE', 'AU', 'ES']),
);
/**
 * WHERE a job may physically sit for us to serve it when the listing makes NO
 * claim about who may take it (§4e). Default = the audience's own countries PLUS
 * the sponsored destinations: those are exactly the places a candidate can work
 * from — either they already live there, or the relocation route takes them there.
 */
const AUDIENCE_SERVE_COUNTRIES = requireIso2List(
  'AUDIENCE_SERVE_COUNTRIES',
  upperList('AUDIENCE_SERVE_COUNTRIES', [
    ...new Set([...AUDIENCE_COUNTRIES, ...AUDIENCE_SPONSOR_COUNTRIES]),
  ]),
);

export const config = {
  store: {
    kind: STORE_KIND,
    localPath: str('LOCAL_STORE_PATH', './data/store/jobs.json'),
    supabaseUrl: str('SUPABASE_URL') || undefined,
    supabaseServiceRoleKey: str('SUPABASE_SERVICE_ROLE_KEY') || undefined,
    // upsert_jobs tuning (SupabaseJobStore.upsertMany only — expire/record RPCs
    // keep the requestWithRetry defaults of 30s/8 attempts). A heavy upsert batch
    // can run past the 30s per-attempt timeout; with 8 retries that becomes an 8x
    // retry storm on a request that was merely slow, not failing. Give it a longer
    // per-attempt budget and fewer attempts: ~90s wall-clock, 3 tries.
    upsertTimeoutMs: num('UPSERT_TIMEOUT_MS', 90_000),
    upsertMaxRetries: num('UPSERT_MAX_RETRIES', 3),
    // Rows per upsert_jobs() call. Was a hardcoded 500; made a knob on
    // 2026-08-15 because 500-row batches started failing against the live
    // instance with Postgres 57014 "canceling statement due to statement
    // timeout" — repeatably, and on GitHub's runners as well as locally, so it
    // is the statement's cost and not a client/network problem.
    //
    // The evidence is a clean split by SIZE, not by source: in the same run, at
    // the same moment, jobicy/remoteok (100 rows), arbeitnow (154) and remotive
    // (16) all committed in one call, while ats (2,657) and himalayas (3,800) —
    // the only two chunked into 500s — died on their 3rd batch. Retry spacing
    // put the server-side cancel at ~15-20s per 500-row call.
    //
    // Default stays 500 so this change moves nothing on its own; lower it via
    // env where the instance needs it (the fetch:all workflow sets 150). Timeout
    // and batch size are two ends of one budget: raising UPSERT_TIMEOUT_MS does
    // NOT help here, because the cancel comes from the SERVER's statement_timeout,
    // which the client cannot extend. Shrinking the statement is the only lever.
    upsertBatchSize: requirePositive('UPSERT_BATCH_SIZE', num('UPSERT_BATCH_SIZE', 500)),
  },

  audience: {
    // WHO the board is served to (candidate-eligibility model, ARCHITECTURE.md
    // §"Candidate eligibility"). Audience-as-config: changing this serves a
    // different market WITHOUT re-ingesting sources — the per-job eligibility
    // FACTS are stored audience-independently; only the verdict is recomputed.
    // Default = the Maghreb. Tokens are uppercase (ISO 3166-1 alpha-2 / REGION_TOKENS).
    countries: AUDIENCE_COUNTRIES,
    // NOTE: no 'WORLDWIDE' here. Worldwide is a BOOLEAN fact on a job's
    // eligibility (classifyLabels.worldwide), never emitted as a region TOKEN, so
    // listing it as an audience region matched nothing — inert today, but a
    // future dict edit that did emit a WORLDWIDE token would silently widen
    // verdicts. These are the only tokens REGION_TOKENS actually produces.
    regions: upperList('AUDIENCE_REGIONS', ['AFRICA', 'MENA', 'EMEA']),
    // Accepted UTC offset band for the SOFT timezone signal (evaluate.ts): a job
    // restricted to any offset in this band is treated as location-open. Maghreb
    // spans +0..+2; +3 is the overlap-tolerance edge. Configurable (not hardcoded)
    // so a different market is a config change AND so recompute_audience_verdict()
    // can be called with the matching band. Comma-separated ints in env.
    timezones: intList('AUDIENCE_TIMEZONE_OFFSETS', [0, 1, 2, 3]),

    // WHERE a visa-sponsored (relocation) job must physically sit for us to
    // serve it. ARCHITECTURE.md §4d. This narrows the sponsored route ONLY —
    // fully-remote listings are untouched by it whatever their `visa` says,
    // because a remote job is worked from where the candidate already lives, so
    // the employer's country answers nothing. evaluate.ts enforces that
    // (`requiresRelocation`); it is not an assumption about the normalizers.
    //
    // Rationale: 'sponsored' short-circuits the location check entirely (the
    // employer relocates the hire, so the CANDIDATE's country is moot). That is
    // still true, but it left the JOB's country unconstrained — the board was
    // offering relocation to anywhere on earth. The client serves a specific set
    // of destination markets, so the relocation route is now bounded by them.
    //
    // Audience-independent facts stay audience-independent: this is a config
    // knob like AUDIENCE_COUNTRIES, so changing the destination list is a
    // recompute (migration 0037's recompute_audience_verdict), not a re-ingest.
    sponsorCountries: AUDIENCE_SPONSOR_COUNTRIES,

    // ---- §4e. Out-of-scope country gate for UNCLAIMED listings -------------
    // WHERE a job may physically sit when the listing makes NO claim about who
    // may take it. This narrows ONLY rows whose verdict would be 'unknown' — a
    // row asserting worldwide / a region / a country is judged on that assertion
    // exactly as before, so the gate can never contradict a stated openness claim.
    //
    // WHY IT EXISTS: the §4d gate reads `location.country` on the *sponsored,
    // non-remote* branch only, so every other route ignored the column entirely.
    // Audited 2026-08-19 against a live 6-source corpus: 761 of 2,571 served rows
    // (29.6%) sat physically in the US, 751 of them from `ats` — and every one of
    // those 751 ALREADY had country='US' stored on it. The fact was on the row,
    // resolved, and nothing read it. 597 of the 671 remote US rows asserted no
    // openness at all; the 74 that did are EMEA-asserted employers and stay eligible.
    serveCountries: AUDIENCE_SERVE_COUNTRIES,
    // Kill switch for that gate. ON by default — an unclaimed listing sitting
    // somewhere we do not serve is not inventory, it is noise. Set false to
    // reproduce pre-§4e verdicts (what the §4e rollout does to measure the delta).
    countryGate: bool('AUDIENCE_COUNTRY_GATE', true),

    // What to do with a sponsored job whose physical country we could NOT
    // resolve (src/location/) — "Hybrid", "In-Office", "Distributed", or no
    // location label at all. Measured live 2026-08-09: 536 of 3,128 sponsored
    // rows (17.1%), of which ~72% are those genuinely non-place labels.
    //
    // Default FALSE (strict): unresolved ⇒ 'ineligible'. A relocation listing
    // that will not say which country you would relocate TO cannot be shown as
    // one of six named destination markets — and for a relocation product it is
    // close to useless anyway. Set true to keep them as 'unknown' (visible,
    // never claimed) while tuning the gazetteer.
    //
    // ⚠ Pair strictness with INGEST_ELIGIBILITY_FILTER=off during rollout: with
    // the gate ON, 'ineligible' rows are dropped before the write and a later
    // gazetteer improvement can NOT recover them via recompute_audience_verdict
    // (they were never stored). See ARCHITECTURE.md §4b "one-way lean".
    allowUnresolvedSponsorCountry: bool('SPONSOR_ALLOW_UNRESOLVED_COUNTRY', false),
  },

  ingest: {
    // Lean the Supabase SERVING set to the audience: when on, the Supabase store
    // drops listings whose verdict is a confident 'ineligible' before writing
    // (never 'unknown' or 'eligible'). The LOCAL store ignores this and keeps the
    // FULL archive (raw_json + every row) regardless. Default OFF until the
    // verdicts are verified against real data; flip to on once trusted.
    eligibilityFilter: bool('INGEST_ELIGIBILITY_FILTER', false),
  },

  expiry: {
    // Staleness sweep (ARCHITECTURE.md Decision 1C). A nightly net that expires
    // any active job not re-seen in this many days — the grace window. It is the
    // ONLY expiry mechanism for capped sources (Himalayas/Jobicy fetch a freshest
    // window, so the per-run "not seen = expired" path would flap jobs in and out;
    // they opt out of it via SourceFetcher.fetchesCompleteSet=false). For complete
    // sources it's just a backstop that also catches a source going quiet.
    // Keep it >= a few fetch cycles so one failed/partial fetch can't expire live jobs.
    // Belt-and-suspenders to the AUTHORITATIVE DB floor (migration 0013): a value
    // below 1 (especially 0) would have the sweep expire every active job, so fail
    // LOUD at startup rather than silently wipe data. The store-constructor pattern.
    staleDays: requirePositive('EXPIRY_STALE_DAYS', num('EXPIRY_STALE_DAYS', 3)),
    /**
     * Per-source overrides of the grace window above (ARCHITECTURE.md §4f). The
     * sweep stays ONE statement over all sources; a source listed here is judged
     * on its own window instead of the shared default. Use it when a source's
     * fetch window is much narrower than the lifetime of the postings it lists —
     * otherwise the sweep expires jobs whose employers are still hiring.
     */
    staleDaysBySource: parseStaleDaysBySource(
      str('EXPIRY_STALE_DAYS_BY_SOURCE', DEFAULT_STALE_DAYS_BY_SOURCE),
    ),
  },

  health: {
    // Dead-man's-switch for fetch:all (ARCHITECTURE.md issue 1). A run is UNHEALTHY
    // — and exits non-zero so the scheduler alerts instead of going silent — if it
    // writes fewer than this many jobs total (inserted + updated across all
    // sources). Default 50: a real floor, not just absolute zero. The active boards
    // re-upsert their whole window every run (hundreds–thousands of `updated`), so
    // 50 is comfortably below a healthy run yet still trips on the silent killer —
    // an upstream API/schema change that lets fetches "succeed" yet drops most rows
    // at validation. Note the verdict ALSO requires at least one source to succeed
    // (see fetch:all), so a run where every active source is skipped/errored fails
    // even if some stale write squeaks past this floor.
    minWritten: num('HEALTHCHECK_MIN_WRITTEN', 50),
  },

  runHistory: {
    // Persist one row PER SOURCE PER RUN to `ingestion_runs` (migration 0012)
    // after each fetch:all, so anomaly detection can become RELATIVE (vs a
    // trailing baseline), not just the absolute dead-man's-switch — and a future
    // admin dashboard has run history to read. Writing is best-effort: a logging
    // failure never fails the fetch or changes its exit code (see fetch-all.ts).
    // Default ON only when JOB_STORE=supabase (the Supabase store writes via the
    // record_ingestion_runs RPC). The local store still appends to a JSONL file
    // when this is forced on (INGESTION_RUN_HISTORY=1); set =0 to disable.
    enabled: bool('INGESTION_RUN_HISTORY', STORE_KIND === 'supabase'),
  },

  pipeline: {
    // Per-source wall-clock backstop. source.run() is raced against this; on
    // timeout the source is reported 'error' (isolated like any other failure)
    // so one slow/hung endpoint can't dominate a run. The orphaned fetch loop is
    // not aborted mid-flight, but fetch:all exits at the end so it dies with the
    // process. Keep below the workflow's job timeout (timeout-minutes: 20).
    sourceTimeoutMs: num('SOURCE_TIMEOUT_MS', 600_000),
    // Freshness horizon: never INGEST a job whose posted_date is older than this
    // many days. first_seen_at marks when WE pulled a job, not when it was posted,
    // so a source that lists years-old reqs (e.g. ATS evergreen postings) would
    // otherwise enter inventory as 'active' — and reactivate on every fetch, since
    // upsert resets status to 'active'. A null/unparseable posted_date is kept (no
    // date to judge; the staleness sweep is the net there). Tune per how long a
    // listing stays plausibly open for your audience.
    maxJobAgeDays: num('MAX_JOB_AGE_DAYS', 60),
  },

  notify: {
    // The email notification worker (ARCHITECTURE.md §9). Runs after fetch:all,
    // matches new jobs to profiles, and sends one digest per user via Resend.
    // It is Supabase-only (needs profiles/notifications), so JOB_STORE must be
    // 'supabase' when this runs.
    //
    // Resend is called via its plain HTTP API (no SDK), matching the rest of the
    // pipeline. Get a key + verify a sending domain at resend.com.
    resendApiKey: str('RESEND_API_KEY'),
    // The verified "From". Resend's shared sandbox 'onboarding@resend.dev' works
    // for testing but only delivers to your own account address — set a real
    // verified-domain sender before launch.
    fromEmail: str('NOTIFY_FROM_EMAIL', 'GlobalEmploi <onboarding@resend.dev>'),
    // Public base URL of the user web app, used for "view all" / "manage
    // preferences" links in the digest. Links are omitted when unset.
    appUrl: str('NOTIFY_APP_URL') || undefined,
    // Cold start: when worker_state has no watermark yet (very first run), only
    // look back this many days so the first digest can't dump the whole active
    // table on every matching user.
    coldStartLookbackDays: num('NOTIFY_COLD_START_LOOKBACK_DAYS', 1),
    // Safety lag subtracted from the DB-clock cutoff. first_seen_at defaults to the INSERT txn's
    // START time, so a slow upsert can commit rows stamped before `cutoff` yet only visible after
    // the matcher read — they'd fall below the next window and never be emailed. Subtracting a lag
    // >= the longest plausible upsert makes such in-flight inserts land in the NEXT window. Costs
    // at most this much digest freshness (harmless for a daily/8h digest).
    cutoffLagMs: num('NOTIFY_CUTOFF_LAG_MS', 300_000),
    // match_new_jobs is O(users × new-jobs); a heavy/fallen-behind window can exceed the 30s default
    // per-attempt timeout and, with 8 retries, re-run the same expensive scan 8× (a storm). Give it a
    // longer per-attempt budget + a SINGLE attempt, mirroring the upsert_jobs UPSERT_* knobs.
    matchTimeoutMs: num('NOTIFY_MATCH_TIMEOUT_MS', 120_000),
    matchRetries: num('NOTIFY_MATCH_RETRIES', 1),
    // Never window further back than this. A stale or missing watermark would otherwise make the
    // matcher scan an unbounded [since, cutoff) range. Jobs older than this that were never notified
    // are dropped by design (the digest is a "new jobs" feed, not a backfill). NOTE: the floor is
    // measured from the LAGGED cutoff above, so both ends of [since, cutoff) share one clock.
    maxWindowDays: num('NOTIFY_MAX_WINDOW_DAYS', 7),
    // Jobs listed in the email body before collapsing to "+N more". Kept small so
    // the digest stays a scannable teaser, not an endless scroll — the CTA sends
    // them to the site for the rest. ALL matched jobs are still logged to
    // notifications (the dedup index) regardless of this cap.
    maxJobsPerDigest: num('NOTIFY_MAX_JOBS_PER_DIGEST', 8),
    // How many user digests to send concurrently, and the Resend rate ceiling.
    // Resend's default is ~2 req/s (=120/min); keep maxReqPerMin under your plan.
    concurrency: Math.max(1, num('NOTIFY_CONCURRENCY', 5)),
    maxReqPerMin: num('NOTIFY_MAX_REQ_PER_MIN', 100),
    // Match + render + log to stdout, but DON'T send or write notifications.
    // The safe way to try the worker before a Resend key / real users exist.
    dryRun: bool('NOTIFY_DRY_RUN', false),
  },

  jobicy: {
    // No auth. Remote-only board. A single request returns the latest `count`
    // jobs for the given filters (the API has no pagination — `count` is the cap).
    // Probed 2026-06-25: the real server cap is 100 (asking 150/200/500 still
    // returns 100), NOT 50 as the old docs claimed. We optionally fan out over
    // several geos, one request each, to pull more than 100.
    count: Math.min(100, num('JOBICY_COUNT', 100)),
    // Jobicy geo slugs (e.g. "usa", "europe", "uk", "canada"). Empty = worldwide.
    geos: list('JOBICY_GEOS', []),
    // Optional single industry slug (e.g. "marketing", "engineering") applied to all geos.
    industry: str('JOBICY_INDUSTRY') || undefined,
    // Optional keyword search applied to all requests.
    tag: str('JOBICY_TAG') || undefined,
    maxReqPerMin: num('JOBICY_MAX_REQ_PER_MIN', 20),
  },

  himalayas: {
    // No auth. Remote-only board. Paginated: ?limit=N&offset=M. The API hard-caps
    // page size at 20 (asking 50/100 still returns 20). We keep 19 conservatively
    // — an older note reported placeholder companyName/companyLogo at exactly
    // limit=20; that wasn't reproducible on 2026-06-25, but 19 costs ~5% and
    // avoids relitigating it. Page via offset up to maxPages.
    limit: Math.min(20, num('HIMALAYAS_LIMIT', 19)),
    // IMPORTANT: maxPages bounds the steady-state ACTIVE inventory for this
    // source, not just one run's volume — markMissingAndExpire expires every
    // active Himalayas job we don't re-fetch (it is whole-source, not windowed).
    // Probed 2026-06-25: totalCount ≈ 91k worldwide → full board ≈ 4,800 pages
    // (~160 min at 30 req/min). Default 200 pages ≈ 3,800 freshest jobs (~8 min)
    // is a deliberate freshest-N window; raise HIMALAYAS_MAX_PAGES toward ~4800
    // to carry the whole board.
    maxPages: num('HIMALAYAS_MAX_PAGES', 200),
    maxReqPerMin: num('HIMALAYAS_MAX_REQ_PER_MIN', 30),
  },

  arbeitnow: {
    // No auth. Germany/EU + remote board. Paginated: ?page=N (~100/page).
    maxPages: num('ARBEITNOW_MAX_PAGES', 3),
    maxReqPerMin: num('ARBEITNOW_MAX_REQ_PER_MIN', 30),
    // Arbeitnow's per-job payload carries NO visa flag (probed 2026-06-26 — the
    // documented `visa_sponsorship` field is absent from every row), but the API
    // honors two SERVER-SIDE filters that each carry an eligibility signal:
    //  - ?visa_sponsorship=true → employer sponsors a work visa  ⇒ visa 'sponsored'
    //  - ?remote=true           → remote role, no work visa       ⇒ visa 'not_required'
    // Default: fetch the visa-sponsored bucket ONLY. It's the high-precision,
    // net-new (on-site-abroad, sponsored) inventory this source is re-activated
    // for. The remote bucket on this Germany/EU board is mostly EU-residence-
    // bound, so those rows land as 'unknown' (kept, never claimed worldwide);
    // enable it for measurement/experiments via ARBEITNOW_REMOTE.
    fetchVisaSponsored: bool('ARBEITNOW_VISA_SPONSORED', true),
    fetchRemote: bool('ARBEITNOW_REMOTE', false),
  },

  remotive: {
    // No auth. Remote-only board. Single request (no pagination; `limit` caps it).
    // The endpoint returns its whole feed up to `limit`, so this is a safety
    // ceiling, not a tuning knob — set it well above the live feed size (probed
    // 2026-06-25: the no-auth feed was only ~32 jobs) so we never truncate.
    // ToS: data is ~24h delayed and callers must poll AT MOST ~4×/day — so run
    // this once per day, not on every pipeline pass. Attribution required.
    limit: num('REMOTIVE_LIMIT', 2000),
    // Optional category/search filters (Remotive's ?category= / ?search=).
    category: str('REMOTIVE_CATEGORY') || undefined,
    search: str('REMOTIVE_SEARCH') || undefined,
  },

  remoteok: {
    // No auth, but the API 403s without a browser-like User-Agent, and the first
    // array element is a legal/attribution object (skipped in the client). ToS
    // requires a DOFOLLOW backlink + "Remote OK" credit wherever jobs are shown.
    userAgent: str('REMOTEOK_USER_AGENT', 'Mozilla/5.0 (compatible; JobMarketBot/1.0)'),
  },

  ats: {
    // Per-company public ATS endpoints (Greenhouse/Lever/Ashby). No auth. The
    // company list lives in src/sources/ats/companies.ts — THAT is the file to
    // edit to add/remove companies. One request per company (no pagination).
    maxReqPerMin: num('ATS_MAX_REQ_PER_MIN', 60),
  },

  jobBank: {
    /**
     * Optional `searchstring` fan-out — the only server-side lever on WHICH
     * postings the feed returns (the endpoint ignores NOC/TEER parameters, and
     * `rows`/`page`/`fage` too). Empty (the default) issues ONE unfiltered
     * request covering every foreign-candidate posting in the window; listing
     * terms issues one request per term and dedupes by job number.
     */
    queries: list('JOBBANK_QUERIES', []),
    /**
     * jobbank.gc.ca's robots.txt sets `Crawl-delay: 5`. This is that delay in
     * ms, enforced between our requests. Setting it below the published value is
     * a decision to ignore the site's stated policy — don't.
     */
    crawlDelayMs: requirePositive('JOBBANK_CRAWL_DELAY_MS', num('JOBBANK_CRAWL_DELAY_MS', 5_000)),
    /** Per-request timeout. The feed answers in well under a second. */
    timeoutMs: requirePositive('JOBBANK_TIMEOUT_MS', num('JOBBANK_TIMEOUT_MS', 30_000)),
    /**
     * Job Bank rejects unidentified clients, so a real User-Agent is a
     * requirement, not a nicety. Keep it descriptive and contactable — it is how
     * their operators reach us instead of silently blocking the pipeline.
     */
    userAgent: str(
      'JOBBANK_USER_AGENT',
      'JobMarketBot/1.0 (job board aggregator; set JOBBANK_USER_AGENT to add contact details)',
    ),
  },

} as const;

export type Config = typeof config;

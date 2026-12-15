/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  PERSISTENCE ABSTRACTION — read this before swapping in Supabase.          ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                            ║
 * ║  Every part of the pipeline talks to persistence ONLY through this         ║
 * ║  `JobStore` interface. Today the default implementation is                 ║
 * ║  `LocalJsonJobStore` (writes a JSON file). When the real Next.js/Supabase  ║
 * ║  project exists, you add a `SupabaseJobStore` that implements this same    ║
 * ║  interface — and NOTHING ELSE in the pipeline changes.                     ║
 * ║                                                                            ║
 * ║  EXACTLY what to do to go live on Supabase:                                ║
 * ║                                                                            ║
 * ║  1. Nothing to install — SupabaseJobStore talks to PostgREST over `fetch`. ║
 * ║                                                                            ║
 * ║  2. The table + write logic already exist in the database:                 ║
 * ║     supabase/migrations/0001_init_jobs.sql defines `jobs` (fingerprint is  ║
 * ║     the PK; location is flattened to city/region/country/lat/lng; there is ║
 * ║     NO raw_json column) plus two RPCs the store calls:                     ║
 * ║       - upsert_jobs(p_jobs jsonb)        — preserves first_seen_at, bumps   ║
 * ║         last_seen_at, (re)sets status='active'. Same semantics as the      ║
 * ║         LocalJsonJobStore merge logic.                                     ║
 * ║       - expire_missing_jobs(p_source, p_ids[]) — expires active jobs not   ║
 * ║         in p_ids; no-op on an empty list (a failed fetch can't wipe a      ║
 * ║         source).                                                           ║
 * ║                                                                            ║
 * ║  3. Implement the two methods in SupabaseJobStore.ts:                      ║
 * ║       upsertMany(jobs):                                                    ║
 * ║         flatten location.*, drop raw_json, then call upsert_jobs in        ║
 * ║         batches of ~500 rows: supabase.rpc('upsert_jobs', { p_jobs }).     ║
 * ║       markMissingAndExpire(source, seenExternalIds):                       ║
 * ║         supabase.rpc('expire_missing_jobs',                                ║
 * ║           { p_source: source, p_seen_ids: seenExternalIds }).              ║
 * ║                                                                            ║
 * ║  4. In src/store/index.ts, the factory already switches on JOB_STORE.      ║
 * ║     Set JOB_STORE=supabase and provide SUPABASE_URL +                      ║
 * ║     SUPABASE_SERVICE_ROLE_KEY. Done — fetchers/normalizers are untouched.  ║
 * ║                                                                            ║
 * ║  Note: use the SERVICE ROLE key for the ingestion pipeline (server-side,   ║
 * ║  bypasses RLS). NEVER ship that key to the Next.js client bundle.          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import type { CanonicalJob, SourceName } from '../types';

export interface UpsertResult {
  /** Rows newly created. */
  inserted: number;
  /** Existing rows whose fields were refreshed. */
  updated: number;
}

export interface ExpireResult {
  /** Rows transitioned active -> expired because the source stopped listing them. */
  expired: number;
}

/**
 * One source's outcome within a single `fetch:all` invocation — the durable,
 * queryable form of a console RunSummary (sample/run-id stripped; the store
 * stamps the run id + created_at). Persisted by `recordRuns` so anomaly
 * detection can become RELATIVE (vs a trailing baseline) instead of only
 * absolute, and so a future admin dashboard has run history to read. See
 * supabase/migrations/0012_ingestion_runs.sql.
 */
export interface IngestionRunRecord {
  source_name: string;
  status: 'ok' | 'skipped' | 'error';
  fetched: number;
  valid: number;
  invalid: number;
  inserted: number;
  updated: number;
  expired: number;
  duration_ms: number;
  /** Skip/error reason, or null on a clean run. */
  message: string | null;
}

/**
 * One source's at-rest footprint in the store — row counts by lifecycle plus the
 * most recent `last_seen_at` for the source. The read-only counterpart to the
 * write/lifecycle results above: it powers the `inspect:store` health check and
 * is identical across backends (the local store tallies its JSON; the Supabase
 * store reads it from the store_summary() RPC, migration 0016).
 */
export interface StoreSummary {
  source_name: string;
  total: number;
  active: number;
  expired: number;
  /** ISO-8601 string of max(last_seen_at) for the source, or null if none. */
  last_seen_at: string | null;
}

/**
 * Thrown by `upsertMany` when a batch fails AFTER one or more earlier batches
 * have already committed. Batches are persisted one PostgREST call at a time and
 * each call is its own transaction, so a mid-loop failure leaves real rows in the
 * table. `committed` carries those counts so the caller can still credit them to
 * the run's write total (the fetch:all health gate) instead of treating a partial
 * write as zero. The original failure is preserved on `cause`.
 */
export class UpsertPartialError extends Error {
  constructor(
    readonly committed: UpsertResult,
    override readonly cause: unknown,
  ) {
    const written = committed.inserted + committed.updated;
    const reason = cause instanceof Error ? cause.message : String(cause);
    super(`upsert failed after committing ${written} row(s): ${reason}`);
    this.name = 'UpsertPartialError';
  }
}

export interface JobStore {
  /**
   * Insert new jobs or refresh existing ones, keyed by `fingerprint`.
   * Implementations must preserve `first_seen_at`, bump `last_seen_at`, and
   * (re)set status to 'active' on every seen job.
   *
   * An implementation that persists in multiple non-atomic batches MUST throw
   * `UpsertPartialError` (carrying the rows already committed) if a later batch
   * fails, so a partial write is never silently counted as zero.
   */
  upsertMany(jobs: CanonicalJob[]): Promise<UpsertResult>;

  /**
   * Expire jobs that belong to `sourceName` but were NOT present in the latest
   * fetch (their external id is not in `seenExternalIds`). This is how listings
   * that vanished from a source get marked stale without being deleted.
   *
   * Correct ONLY when the run fetched the source's COMPLETE active set — a
   * partial/capped fetch would wrongly expire everything it didn't re-fetch.
   * Capped sources skip this and rely on `expireStale` instead (see runSource).
   */
  markMissingAndExpire(sourceName: string, seenExternalIds: string[]): Promise<ExpireResult>;

  /**
   * Staleness sweep (ARCHITECTURE.md Decision 1C). Expire every active job whose
   * `last_seen_at` is older than `maxAgeMs` — i.e. not re-seen within the grace
   * window. Source-agnostic: it runs once per cycle as a global net.
   *
   * This is what makes capped sources correct (they never see their whole
   * inventory in one run, so a job stays active as long as it reappears within
   * the window) and what catches a source that goes quiet entirely.
  *
   * `overridesMsBySource` gives a source its OWN window (ARCHITECTURE.md §4f).
   * One shared window assumes every source re-sees its inventory at a similar
   * rate; `job_bank` breaks that assumption (a rolling ~48h feed over postings
   * that stay open for weeks), so on the shared window its rows are expired
   * while the employer is still hiring. Sources absent from the map use
   * `maxAgeMs`. Implementations MUST apply this as ONE atomic sweep — a default
   * pass followed by per-source passes would expire the long-window rows before
   * their own pass ever ran.
   */
  expireStale(
    maxAgeMs: number,
    overridesMsBySource?: Readonly<Partial<Record<SourceName, number>>>,
  ): Promise<ExpireResult>;

  /**
   * Persist one row per source for a single `fetch:all` invocation (all sharing
   * `runId`) — the run-history substrate (see `IngestionRunRecord`). This is
   * OBSERVABILITY, not lifecycle data: callers MUST treat a failure here as
   * non-fatal (the fetch's exit code must never depend on logging succeeding).
   * Backends mirror the rest of the store — Supabase writes via a SECURITY
   * DEFINER RPC; the local store appends to a JSONL file next to the job store.
   */
  recordRuns(runId: string, runs: IngestionRunRecord[]): Promise<void>;

  /**
   * Read-only per-source footprint for the `inspect:store` health check: one
   * `StoreSummary` per source (total/active/expired counts + the latest
   * last_seen_at), backend-agnostic. Both implementations return the same shape,
   * so the script prints one table for either backend (no special-casing).
   */
  summarize(): Promise<StoreSummary[]>;

  /** Optional cleanup hook (close DB connections, flush, etc.). */
  close?(): Promise<void>;
}

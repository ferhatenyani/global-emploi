/**
 * SupabaseJobStore — production JobStore backed by Supabase (Postgres + PostgREST).
 *
 * It implements the same `JobStore` contract as LocalJsonJobStore, so the ONLY
 * change to go live is `JOB_STORE=supabase` (the factory in ./index.ts does the
 * rest). Fetchers and normalizers are untouched.
 *
 * Transport: the shared PostgREST RPC client (src/util/supabaseRpc.ts) over plain
 * `fetch` — no SDK dependency, keeping the pipeline as dependency-light as the rest
 * of src/. That client runs every call through requestWithRetry, so the WRITE path
 * rides out transient 5xx/429/network blips and per-attempt timeouts exactly like
 * the fetch path and the notify worker — one resilience policy, not three. The store
 * touches the DB ONLY through the SECURITY DEFINER RPCs defined in supabase/migrations,
 * never the `jobs` table directly — so service_role needs no table grants:
 *   - upsert_jobs(p_jobs jsonb)                 (0004) preserves first_seen_at,
 *                                               bumps last_seen_at, (re)activates,
 *                                               returns {inserted, updated}
 *   - expire_missing_jobs(p_source, p_ids[])    (0001) expires a source's jobs
 *                                               not in the just-seen id list;
 *                                               no-op on an empty list
 *   - expire_stale_jobs(p_days)                 (0003) global staleness sweep
 *   - record_ingestion_runs(p_run_id, p_rows)   (0012) durable run-history rows,
 *                                               one per source per fetch:all pass
 *   - store_summary()                           (0016) read-only per-source
 *                                               total/active/expired + last_seen_at
 *                                               for the inspect:store health check
 * Those RPCs are granted to `service_role` only, so this store MUST run with the
 * service-role key (server-side). NEVER ship that key to a browser.
 */
import type { CanonicalJob, SourceName } from '../types';
import type { ExpireResult, IngestionRunRecord, JobStore, StoreSummary, UpsertResult } from './JobStore';
import { UpsertPartialError } from './JobStore';
import { config } from '../config';
import { evaluateEligibility } from '../eligibility';
import { createLogger } from '../util/logger';
import { createRpcClient, type RpcClient } from '../util/supabaseRpc';
import { chunk } from '../util/chunk';
import { describeOverrides, type StaleWindowsMs } from './staleWindows';

const log = createLogger('store:supabase');

/**
 * Rows per upsert_jobs() call. Env-tunable (`UPSERT_BATCH_SIZE`, default 500) —
 * the size is the lever when the server cancels the statement with 57014; see
 * the rationale on `config.store.upsertBatchSize`.
 *
 * Read at CALL time, not module load, like the timeout/retry knobs below: tests
 * mock `../config`, and a top-level read binds the value before the mock exists.
 */
const upsertBatch = (): number => config.store.upsertBatchSize;

export interface SupabaseJobStoreConfig {
  url: string;
  serviceRoleKey: string;
}

/**
 * The exact shape upsert_jobs() expects: location.* flattened into columns, the
 * eligibility.* facts flattened into elig_* columns, plus the precomputed
 * `audience_verdict`. raw_json and the lifecycle fields (status/first_seen_at/…)
 * are dropped — the RPC sets those itself. Keys must match the jsonb_to_recordset
 * signature in supabase/migrations/0009.
 *
 * The verdict is computed HERE in TS (the canonical decision rule, evaluate.ts)
 * against the configured audience and stored, so the serving query is a plain
 * indexed column read. The eligibility FACTS are stored too, so a future audience
 * change recomputes the verdict from them WITHOUT re-ingesting (see 0009's
 * recompute_audience_verdict).
 */
export function jobToRow(job: CanonicalJob): Record<string, unknown> {
  return {
    fingerprint: job.fingerprint,
    source_name: job.source_name,
    source_external_id: job.source_external_id,
    title: job.title,
    company: job.company,
    city: job.location.city,
    region: job.location.region,
    country: job.location.country,
    lat: job.location.lat,
    lng: job.location.lng,
    contract_type: job.contract_type,
    is_remote: job.is_remote,
    salary_min: job.salary_min,
    salary_max: job.salary_max,
    salary_currency: job.salary_currency,
    salary_period: job.salary_period,
    category: job.category,
    language: job.language,
    posted_date: job.posted_date,
    source_url: job.source_url,
    description: job.description,
    elig_worldwide: job.eligibility.worldwide,
    elig_regions: job.eligibility.regions,
    elig_countries: job.eligibility.countries,
    elig_timezones: job.eligibility.timezones,
    elig_visa: job.eligibility.visa,
    elig_raw: job.eligibility.raw,
    audience_verdict: evaluateEligibility(config.audience, job),
  };
}

export class SupabaseJobStore implements JobStore {
  private readonly client: RpcClient;

  constructor(config: SupabaseJobStoreConfig) {
    // Fail loud on misconfiguration rather than firing unauthenticated requests.
    if (!config.url) throw new Error('SupabaseJobStore: SUPABASE_URL is required.');
    if (!config.serviceRoleKey) {
      throw new Error('SupabaseJobStore: SUPABASE_SERVICE_ROLE_KEY is required (server-side only).');
    }
    // Shared retrying transport: the service-role key is held inside the client and
    // sent only in request headers (never logged); every RPC gets retry/backoff/
    // timeout from requestWithRetry.
    this.client = createRpcClient({ url: config.url, serviceRoleKey: config.serviceRoleKey, logger: log });
  }

  async upsertMany(jobs: CanonicalJob[]): Promise<UpsertResult> {
    if (jobs.length === 0) return { inserted: 0, updated: 0 };

    // Ingest gate (config INGEST_ELIGIBILITY_FILTER, default off): lean the
    // SERVING set to the audience by dropping ONLY confirmed-ineligible listings
    // before writing. Never drops 'unknown' or 'eligible'. This is intentionally
    // in the Supabase store and not LocalJsonJobStore, so the local store keeps
    // the FULL archive (raw_json + every row) regardless of this flag.
    let candidates = jobs;
    if (config.ingest.eligibilityFilter) {
      candidates = jobs.filter(
        (job) => evaluateEligibility(config.audience, job) !== 'ineligible',
      );
      const dropped = jobs.length - candidates.length;
      if (dropped > 0) log.info(`ingest gate: dropped ${dropped} ineligible (kept ${candidates.length})`);
      if (candidates.length === 0) return { inserted: 0, updated: 0 };
    }
    const rows = candidates.map(jobToRow);

    // upsert_jobs returns its own {inserted, updated} split (see 0004), so the
    // pipeline never reads the table directly. Sum across batches. Each batch is a
    // separate transaction: if a later one fails (after retries are exhausted), the
    // earlier batches are already committed — surface those counts via
    // UpsertPartialError so the health gate doesn't read a partial write as zero.
    let inserted = 0;
    let updated = 0;
    for (const batch of chunk(rows, upsertBatch())) {
      let r: { inserted: number; updated: number };
      try {
        // upsert_jobs is the one heavy write — a large batch can run past the
        // 30s default per-attempt timeout and, with 8 retries, turn a merely-slow
        // request into a retry storm. Give it a longer timeout + fewer retries
        // (config UPSERT_TIMEOUT_MS / UPSERT_MAX_RETRIES). expire/record RPCs are
        // light and stay on the defaults.
        r = await this.client.rpc<{ inserted: number; updated: number }>(
          'upsert_jobs',
          { p_jobs: batch },
          { timeoutMs: config.store.upsertTimeoutMs, retries: config.store.upsertMaxRetries },
        );
      } catch (err) {
        log.error(`upsertMany: batch failed after committing +${inserted}/~${updated}: ${(err as Error).message}`);
        throw new UpsertPartialError({ inserted, updated }, err);
      }
      inserted += r.inserted ?? 0;
      updated += r.updated ?? 0;
    }

    log.info(`upsertMany: +${inserted} new, ~${updated} updated (${jobs.length} seen)`);
    return { inserted, updated };
  }

  async markMissingAndExpire(sourceName: string, seenExternalIds: string[]): Promise<ExpireResult> {
    // The RPC is a no-op when the seen list is empty, so a failed fetch can't
    // wipe a whole source — the safety guard lives in the SQL.
    const expired = await this.client.rpc<number>('expire_missing_jobs', {
      p_source: sourceName,
      p_seen_ids: seenExternalIds,
    });
    log.info(`markMissingAndExpire(${sourceName}): ${expired} expired (saw ${seenExternalIds.length} ids)`);
    return { expired: expired ?? 0 };
  }

  async expireStale(
    maxAgeMs: number,
    overridesMsBySource: StaleWindowsMs = {},
  ): Promise<ExpireResult> {
    // The RPC takes whole days; round up so a job sitting just under the window
    // (e.g. 2.9 days for a 3-day window) is never expired early.
    const days = Math.ceil(maxAgeMs / 86_400_000);
    // Per-source windows travel as a jsonb map so the sweep stays ONE statement
    // (migration 0041) — see the ordering hazard noted on JobStore.expireStale.
    const overrides: Record<string, number> = {};
    for (const [source, ms] of Object.entries(overridesMsBySource)) {
      if (typeof ms === 'number') overrides[source] = Math.ceil(ms / 86_400_000);
    }
    const expired = await this.client.rpc<number>('expire_stale_jobs', {
      p_days: days,
      p_overrides: overrides,
    });
    log.info(
      `expireStale: ${expired} expired (older than ${days}d` +
        `${describeOverrides(overridesMsBySource)})`,
    );
    return { expired: expired ?? 0 };
  }

  async recordRuns(runId: string, runs: IngestionRunRecord[]): Promise<void> {
    if (runs.length === 0) return;
    // One SECURITY DEFINER RPC (0012) applies the shared run_id and stamps
    // created_at on the DB clock. Callers wrap this in try/catch — a logging
    // failure must never fail the fetch — so we let any RPC error propagate.
    const n = await this.client.rpc<number>('record_ingestion_runs', {
      p_run_id: runId,
      p_rows: runs,
    });
    log.info(`recordRuns: wrote ${n ?? 0} run row(s) (run_id=${runId})`);
  }

  async summarize(): Promise<StoreSummary[]> {
    // Read-only SECURITY DEFINER RPC (0016): one row per source, aggregated from
    // public.jobs. The counts are SQL bigint, which PostgREST may serialize as a
    // JSON string — coerce to number so the shape matches StoreSummary exactly.
    const rows = await this.client.rpc<
      Array<{
        source_name: string;
        total: number | string;
        active: number | string;
        expired: number | string;
        last_seen_at: string | null;
      }>
    >('store_summary', {});
    const summaries = (rows ?? []).map((r) => ({
      source_name: r.source_name,
      total: Number(r.total),
      active: Number(r.active),
      expired: Number(r.expired),
      last_seen_at: r.last_seen_at,
    }));
    log.info(`summarize: ${summaries.length} source(s)`);
    return summaries;
  }
}

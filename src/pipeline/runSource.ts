import { CanonicalJobSchema, type CanonicalJob } from '../types';
import { config } from '../config';
import { createLogger } from '../util/logger';
import type { JobStore } from '../store';
import { UpsertPartialError } from '../store';
import type { SourceFetcher, SourceFetchResult } from '../sources/types';

/**
 * Race a source's fetch against a wall-clock deadline. On timeout we reject (the
 * caller's try/catch turns it into an isolated 'error'), bounding how long one
 * slow/hung endpoint can hold up a run. The underlying fetch loop isn't aborted
 * mid-flight — fetch:all exits at the end, so any orphan dies with the process.
 */
function runWithDeadline(source: SourceFetcher, ms: number): Promise<SourceFetchResult> {
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`source timed out after ${ms}ms`)), ms);
  });
  return Promise.race([source.run(), deadline]).finally(() => clearTimeout(timer));
}

export interface RunSummary {
  source: string;
  status: 'ok' | 'skipped' | 'error';
  fetched: number;
  valid: number;
  invalid: number;
  inserted: number;
  updated: number;
  expired: number;
  /** Wall-clock for the whole source run (config check → expire), in ms. */
  duration_ms: number;
  message?: string;
  /** First few normalized jobs, for console verification. */
  sample: CanonicalJob[];
}

/**
 * Run ONE source end to end: config check -> fetch+normalize -> validate ->
 * upsert -> expire-missing. Fully error-isolated: any failure is caught and
 * returned as a summary so a sibling source (in fetch:all) is never affected.
 */
export async function runSource(
  source: SourceFetcher,
  store: JobStore,
  opts: { sampleSize?: number; persist?: boolean } = {},
): Promise<RunSummary> {
  const log = createLogger(`pipeline:${source.name}`);
  const sampleSize = opts.sampleSize ?? 3;
  const persist = opts.persist ?? true;

  // Wall-clock the whole source run (config check → expire) for run-history
  // observability. Stamped onto every return path via `done()` below.
  const startedAt = Date.now();
  const done = (summary: RunSummary): RunSummary => ({
    ...summary,
    duration_ms: Date.now() - startedAt,
  });

  const base: RunSummary = {
    source: source.name,
    status: 'ok',
    fetched: 0,
    valid: 0,
    invalid: 0,
    inserted: 0,
    updated: 0,
    expired: 0,
    duration_ms: 0,
    sample: [],
  };

  // 1. Configuration / credentials check — skip cleanly if not ready.
  const cfg = source.checkConfig();
  if (!cfg.ok) {
    const message = `skipped — missing config: ${cfg.missing.join(', ')}`;
    log.warn(message);
    return done({ ...base, status: 'skipped', message });
  }

  try {
    // 2. Fetch + normalize (bounded by a per-source wall-clock deadline).
    const { jobs, completeSet } = await runWithDeadline(
      source,
      config.pipeline.sourceTimeoutMs,
    );
    base.fetched = jobs.length;

    // 3. Validate each job against the canonical schema. Invalid rows are
    //    dropped + logged, never thrown — one bad record can't sink the batch.
    const valid: CanonicalJob[] = [];
    for (const job of jobs) {
      const parsed = CanonicalJobSchema.safeParse(job);
      if (parsed.success) valid.push(parsed.data);
      else {
        base.invalid++;
        log.debug(`invalid job ${job?.source_external_id ?? '?'}: ${parsed.error.issues[0]?.message}`);
      }
    }
    base.valid = valid.length;
    base.sample = valid.slice(0, sampleSize);
    if (base.invalid > 0) log.warn(`${base.invalid} job(s) failed schema validation and were dropped`);

    // 3b. Freshness gate — never ingest a job posted longer ago than the horizon,
    //     and never one dated implausibly far in the future. A source that lists
    //     years-old reqs (ATS evergreen postings) would otherwise enter inventory
    //     as 'active' AND reactivate on every fetch (upsert resets status), so
    //     expiring them after the fact can't hold — they must be stopped here,
    //     before upsert. The ceiling catches the mirror failure: a bad date (e.g.
    //     a ms epoch read as seconds normalizing to ~year 50000) that would
    //     otherwise sail past the floor and pin itself at the top of every sort.
    //     A null/unparseable posted_date is kept (no date to judge; the staleness
    //     sweep is the net for those).
    const freshnessFloor = Date.now() - config.pipeline.maxJobAgeDays * 86_400_000;
    const ceiling = Date.now() + 2 * 86_400_000;
    let futureDrops = 0;
    const fresh = valid.filter((job) => {
      if (!job.posted_date) return true;
      const posted = Date.parse(job.posted_date);
      if (!Number.isFinite(posted)) return true;
      if (posted > ceiling) {
        futureDrops++;
        return false;
      }
      return posted >= freshnessFloor;
    });
    const stale = valid.length - fresh.length;
    if (stale > 0) {
      log.info(
        `freshness gate: dropped ${stale} (posted > ${config.pipeline.maxJobAgeDays}d ago or > 2d ahead; ${futureDrops} future-dated), kept ${fresh.length}`,
      );
    }

    // 4. Persist (upsert + expire jobs that vanished from the source).
    if (persist && fresh.length > 0) {
      const up = await store.upsertMany(fresh);
      base.inserted = up.inserted;
      base.updated = up.updated;
      // Instant "not seen = expired" is correct ONLY for sources that fetch their
      // complete active set. Capped sources (fetchesCompleteSet=false) pull a
      // freshest window, so expiring everything outside it would flap live jobs —
      // they rely on the global staleness sweep (expireStale) instead. A complete-set
      // source can also disown a SINGLE run via result.completeSet=false when it
      // detects truncation, so we never expire live jobs a partial run didn't see.
      if (source.fetchesCompleteSet !== false && completeSet !== false) {
        // Expire off the rows we actually upserted this run (= refreshed
        // last_seen_at), NOT the fetcher's pre-validation seen-list. A row the
        // source still lists but that we dropped in validation or the freshness
        // gate is absent from `fresh`, so it gets expired now instead of
        // lingering `active` (never refreshed, never expired) until the sweep.
        // Trade-off: a row that TRANSIENTLY fails validation this run is expired
        // now and reactivated next run (upsert preserves first_seen_at) — a
        // cosmetic one-cycle flap, no data loss. Strictly better than a genuinely
        // gone invalid/stale row staying active for 3 days.
        const refreshedIds = fresh.map((j) => j.source_external_id);
        const ex = await store.markMissingAndExpire(source.name, refreshedIds);
        base.expired = ex.expired;
      } else {
        log.info('capped source — skipping instant expiry, deferring to staleness sweep');
      }
    } else if (!persist) {
      log.info('persist=false — not writing to store (dry run)');
    }

    log.info(
      `done: fetched ${base.fetched}, valid ${base.valid}, +${base.inserted} new, ~${base.updated} updated, ${base.expired} expired`,
    );
    return done(base);
  } catch (err) {
    const message = (err as Error).message ?? String(err);
    // A partial upsert may have committed rows before a later batch failed. Credit
    // them so fetch:all's health gate counts the real write volume (and the staleness
    // sweep stays gated on an accurate total) even though this source is 'error'.
    if (err instanceof UpsertPartialError) {
      base.inserted = err.committed.inserted;
      base.updated = err.committed.updated;
    }
    log.error(`failed: ${message}`);
    return done({ ...base, status: 'error', message });
  }
}

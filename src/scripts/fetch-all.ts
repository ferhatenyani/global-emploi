/**
 * Run ALL sources, each fully isolated — one source failing never affects the
 * others (Promise.allSettled + per-source try/catch inside runSource).
 *   npm run fetch:all
 */
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { bootstrapNet } from '../util/net';
import { config } from '../config';
import { createJobStore, type IngestionRunRecord } from '../store';
import { getActiveSources } from '../sources';
import { runSource, type RunSummary } from '../pipeline/runSource';
import { printSummary, printFinalTable } from '../pipeline/report';
import { createLogger } from '../util/logger';
import { ghWarning } from '../util/ci';
import { staleOverridesMs } from '../store/staleWindows';

const log = createLogger('fetch:all');

/** Max chars of error detail to put in a CI annotation (kept short + scannable). */
const CI_REASON_MAX = 200;

/**
 * Reduce a source's error message to a CI-annotation-safe one-liner. The raw
 * message can embed a full request URL (whose query string may carry an API key)
 * and up to ~300 chars of response body — neither belongs in a GitHub annotation.
 * Redact any URL, collapse all whitespace to a single line, and hard-cap the
 * length so nothing secret or unbounded leaks.
 */
function ciReason(message: string | undefined): string {
  return (message ?? 'unknown error')
    .replace(/https?:\/\/\S+/gi, '<url>') // drop URLs first — query strings may carry secrets
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CI_REASON_MAX);
}

export interface RunHealth {
  healthy: boolean;
  sweepSafe: boolean;
  noneSucceeded: boolean;
  noData: boolean;
  silentlyEmpty: RunSummary[];
  errored: RunSummary[];
  skipped: RunSummary[];
  totalWritten: number;
}

/**
 * Pure health evaluation over a run's per-source summaries — kept side-effect
 * free so it's unit-testable and seeds future relative-drop work. See main()
 * for the failure modes each flag guards; the definitions of noneSucceeded /
 * noData / silentlyEmpty / healthy are unchanged. sweepSafe is STRICTER than
 * healthy: it additionally requires zero errored sources, because the global
 * staleness sweep expires anything not re-seen this run, and an errored source
 * (e.g. a Himalayas timeout) did NOT bump its jobs' last_seen_at. Running the
 * sweep on a degraded run would age those live jobs out — worse for a windowed
 * source that relies solely on the sweep. Trade-off: ANY errored source now
 * defers the global sweep to the next clean run, so a windowed source's stale
 * jobs linger a few extra hours — strictly better than wrongly draining the
 * board. (A future, more surgical option is a per-source exclude list on
 * expire_stale_jobs; out of scope here.)
 */
export function evaluateRunHealth(summaries: RunSummary[], minWritten: number): RunHealth {
  const errored = summaries.filter((s) => s.status === 'error');
  const skipped = summaries.filter((s) => s.status === 'skipped');
  const succeeded = summaries.filter((s) => s.status === 'ok');
  const totalWritten = summaries.reduce((n, s) => n + s.inserted + s.updated, 0);
  const silentlyEmpty = succeeded.filter((s) => s.fetched > 0 && s.valid === 0);
  const noneSucceeded = summaries.length > 0 && succeeded.length === 0;
  const noData = totalWritten < minWritten;
  const healthy = !noneSucceeded && !noData && silentlyEmpty.length === 0;
  const sweepSafe = healthy && errored.length === 0;
  return { healthy, sweepSafe, noneSucceeded, noData, silentlyEmpty, errored, skipped, totalWritten };
}

async function main() {
  const store = createJobStore();
  const sources = getActiveSources();

  const settled = await Promise.allSettled(sources.map((s) => runSource(s, store)));

  const summaries: RunSummary[] = settled.map((r, i) =>
    r.status === 'fulfilled'
      ? r.value
      : {
          source: sources[i]!.name,
          status: 'error' as const,
          fetched: 0,
          valid: 0,
          invalid: 0,
          inserted: 0,
          updated: 0,
          expired: 0,
          duration_ms: 0,
          message: (r.reason as Error)?.message ?? 'unknown error',
          sample: [],
        },
  );

  for (const s of summaries) printSummary(s);
  printFinalTable(summaries);

  // --- Run-history (observability substrate, ARCHITECTURE.md §5) ---------------
  // Persist one row per source so anomaly detection can become RELATIVE (vs a
  // trailing baseline), not just the absolute dead-man's-switch below. STRICTLY
  // best-effort: a logging failure must never fail the fetch or change the exit
  // code, so it's gated by config, wrapped in try/catch, and runs BEFORE the
  // health gate exits — we want bad runs recorded too. Default on only for
  // JOB_STORE=supabase; the local store appends JSONL when forced on.
  if (config.runHistory.enabled) {
    const runId = randomUUID();
    const records: IngestionRunRecord[] = summaries.map((s) => ({
      source_name: s.source,
      status: s.status,
      fetched: s.fetched,
      valid: s.valid,
      invalid: s.invalid,
      inserted: s.inserted,
      updated: s.updated,
      expired: s.expired,
      duration_ms: s.duration_ms,
      message: s.message ?? null,
    }));
    try {
      await store.recordRuns(runId, records);
      log.info(`run-history: recorded ${records.length} row(s) (run_id=${runId})`);
    } catch (err) {
      log.warn(`run-history write failed (non-fatal): ${(err as Error).message}`);
    }
  }

  // --- Health evaluation (ARCHITECTURE.md issue 1: dead-man's-switch) ----------
  // Failure modes that leave the DB stale while a naive run looks "successful":
  //   (a) no source actually completed — every source errored OR was skipped
  //       (mass-misconfig: keys unset in CI). A skipped source neither fails nor
  //       writes, so counting only errors would let an all-skipped run pass.
  //   (b) sources ran but wrote suspiciously little (< minWritten) — the silent
  //       case, e.g. an API shape change that drops most rows at validation.
  //   (c) a SINGLE source fetched rows yet validated NONE (fetched > 0, valid 0)
  //       without erroring. The total-floor in (b) is too coarse for our skewed
  //       inventory: Himalayas is ~94% of the board, so if an upstream schema
  //       change drops its every row at zod validation, the other sources still
  //       clear minWritten and the run looks healthy — yet Himalayas (windowed,
  //       so it relies solely on the staleness sweep) drains to expired over the
  //       sweep's grace window with nothing alerting. A source that pulls rows but
  //       passes none through the canonical schema is never normal; treat it like
  //       a bad fetch. We key on `valid` (not inserted+updated) so the Supabase
  //       eligibility filter legitimately dropping rows pre-write can't false-trip.
  // Any of these exits non-zero so the scheduler alerts. A partial failure (some
  // sources errored/skipped, but a real source still landed data) is NOT fatal:
  // one flaky board (e.g. a datacenter-IP 403) must not block every fetch.
  const { healthy, sweepSafe, noneSucceeded, noData, silentlyEmpty, errored, skipped, totalWritten } =
    evaluateRunHealth(summaries, config.health.minWritten);

  // Staleness sweep (Decision 1C): one global net after all sources ran. Run it
  // ONLY on a sweep-safe pass — healthy AND error-free. The sweep expires jobs
  // not re-seen, so basing it on a run that refreshed nothing (total outage, a
  // write-nothing API/schema break) or that errored one source (which never
  // bumped its jobs' last_seen_at) could age out live jobs. A windowed source
  // like Himalayas (~94% of inventory) relies SOLELY on this sweep, so an
  // errored/timed-out Himalayas run must defer it, not drive it.
  if (sweepSafe) {
    const { expired } = await store.expireStale(
      config.expiry.staleDays * 86_400_000,
      staleOverridesMs(config.expiry.staleDaysBySource),
    );
    log.info(`staleness sweep: ${expired} expired (> ${config.expiry.staleDays}d unseen)`);
  } else if (healthy) {
    log.warn(
      'degraded run — skipping staleness sweep (a source didn\'t refresh; no destructive expiry)',
    );
  } else {
    log.warn('unhealthy run — skipping staleness sweep (no destructive expiry on a bad fetch)');
  }

  await store.close?.();

  // Surface a partial degradation loudly, but exit 0 on it.
  if ((errored.length > 0 || skipped.length > 0) && healthy) {
    log.warn(
      `degraded: ${errored.length} errored, ${skipped.length} skipped of ${summaries.length} source(s)` +
        (errored.length ? ` — errored: ${errored.map((s) => s.source).join(', ')}` : ''),
    );
    // A degraded run exits 0, so GitHub Actions would otherwise show a green run
    // and send no signal. Emit one `::warning::` per errored source so the silent
    // case is visible on the run summary. Inert outside CI; secrets stripped via
    // ciReason. (Email-on-persistent-failure is a separate, later task.)
    for (const s of errored) {
      ghWarning(`${s.source}: ${ciReason(s.message)}`, {
        title: `fetch:all degraded — ${s.source} errored`,
      });
    }
  }

  if (noneSucceeded) {
    log.error(
      `UNHEALTHY: no source succeeded (${errored.length} errored, ${skipped.length} skipped ` +
        `of ${summaries.length}) — DB not refreshed`,
    );
    process.exit(1);
  }
  if (noData) {
    log.error(
      `UNHEALTHY: nothing written (inserted+updated=${totalWritten}, need >= ${config.health.minWritten}) ` +
        `across ${summaries.length} source(s) — likely an upstream API/schema change; DB not refreshed`,
    );
    process.exit(1);
  }
  if (silentlyEmpty.length > 0) {
    log.error(
      `UNHEALTHY: ${silentlyEmpty.length} source(s) fetched rows but validated none ` +
        `(${silentlyEmpty.map((s) => `${s.source}: ${s.fetched} fetched, 0 valid`).join('; ')}) ` +
        `— likely an upstream schema change silently dropping every row; sweep skipped, DB not refreshed`,
    );
    process.exit(1);
  }

  const okCount = summaries.length - errored.length - skipped.length;
  log.info(`healthy: ${totalWritten} jobs written, ${okCount}/${summaries.length} source(s) ok`);
  process.exit(0);
}

// Run only as a script (tsx src/scripts/fetch-all.ts), not on import — the test
// imports evaluateRunHealth, and importing must have no side effects.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  bootstrapNet();
  main().catch((err) => {
    console.error('Fatal:', err);
    process.exit(1);
  });
}

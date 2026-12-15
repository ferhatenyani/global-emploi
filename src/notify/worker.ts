/**
 * The notification worker (ARCHITECTURE.md §9). Runs after fetch:all:
 *
 *   read watermark  →  match new jobs to profiles (SQL)  →  one digest email
 *   per user (Resend)  →  log each (user, job) to notifications  →  advance
 *   watermark.
 *
 * Design notes worth keeping in mind:
 *   * Matching lives in match_new_jobs() (SQL), so this file is pure plumbing
 *     and the matcher is source-agnostic — activating more job sources later
 *     needs zero changes here.
 *   * Watermark = the DB clock (db_now), not this host's. The candidate window
 *     is [since, cutoff); jobs inserted during the run land in the next window.
 *   * Crash-safety ordering: per user we SEND then LOG immediately, and only
 *     advance the watermark after every user is done. A crash mid-run re-matches
 *     unsent users next time, while already-SENT users are skipped by the dedup
 *     index (match_new_jobs suppresses only status='sent' rows) — at-least-once
 *     email, never silent loss of a whole run. The Resend Idempotency-Key is keyed
 *     on (recipient, job set, window LOWER bound) — see digestIdempotencyKey — so it
 *     has no time-of-execution component: a rerun of the same window reproduces the
 *     same key and Resend dedupes, while a new window or a larger job set is a
 *     genuinely different digest and sends.
 *   * Outage-safety: the watermark advances to min(cutoff, earliest first_seen_at
 *     among FAILED digests' jobs). That rewinds it to just before the earliest
 *     still-owed job, so failed users are re-matched next run while the users who
 *     already got their digest in that range are suppressed by the status='sent'
 *     dedup anti-join (migration 0022/0031) — no permanently dropped recipient, no
 *     double-send. The run still exits non-zero so the caller raises a scheduler alert.
 */
import { createHash } from 'node:crypto';
import { config } from '../config';
import { createLogger } from '../util/logger';
import { createRpcClient } from '../util/supabaseRpc';
import { RateLimiter } from '../util/throttle';
import { chunk } from '../util/chunk';
import { renderDigest, sendEmail } from './email';
import type { MatchRow, UserDigest, SendResult } from './types';

const log = createLogger('notify');

/** What the worker reports back so the CLI can set an exit code. */
export interface NotifyRunSummary {
  matched: number; // (user, job) pairs matched this run
  users: number; // distinct users with at least one match
  sent: number; // digests delivered
  failed: number; // digests that errored
  logged: number; // notification rows written
  dryRun: boolean;
}

const WORKER_KEY = 'notify_email';

export async function runNotificationWorker(): Promise<NotifyRunSummary> {
  // Guard rails: the worker is Supabase-only, and needs a Resend key unless we're
  // just doing a dry run (match + render, no send/log).
  if (config.store.kind !== 'supabase') {
    throw new Error(
      `notify worker requires JOB_STORE=supabase (profiles/notifications live there); got '${config.store.kind}'.`,
    );
  }
  if (!config.notify.dryRun && !config.notify.resendApiKey) {
    throw new Error('notify worker requires RESEND_API_KEY (or set NOTIFY_DRY_RUN=1 to test without sending).');
  }

  const client = createRpcClient({
    url: config.store.supabaseUrl ?? '',
    serviceRoleKey: config.store.supabaseServiceRoleKey ?? '',
    logger: log,
  });

  // 1. Window: [since, cutoff). cutoff is the DB clock so we never skew past
  //    jobs inserted concurrently. since is the stored watermark, or a bounded
  //    cold-start lookback on the very first run.
  const cutoff = new Date(
    Date.parse(await client.rpc<string>('db_now')) - config.notify.cutoffLagMs,
  ).toISOString();
  const stored = await client.rpc<string | null>('get_worker_state', { p_key: WORKER_KEY });
  // Clamp the lookback numerically (ISO string compare is unsafe across serialization
  // formats, so parse to ms). floorMs caps how far back the window can reach: a stale or
  // absent watermark would otherwise build an unbounded — unrunnable — scan.
  const cutoffMs = Date.parse(cutoff);
  const coldStartMs = cutoffMs - config.notify.coldStartLookbackDays * 86_400_000;
  const floorMs = cutoffMs - config.notify.maxWindowDays * 86_400_000;
  const sinceMs = Math.max(stored ? Date.parse(stored) : coldStartMs, floorMs);
  const since = new Date(sinceMs).toISOString();
  const clamped = stored != null && Date.parse(stored) < floorMs; // stale watermark hit the floor
  log.info(
    `window: first_seen_at in [${since}, ${cutoff})` +
      (stored == null ? ' (cold start)' : clamped ? ' (watermark clamped to max window)' : ''),
  );

  // 2. Match (all the real work is in SQL). This scan is O(users × new-jobs); a longer
  //    per-attempt budget + a SINGLE attempt (config.notify.match*) stop a slow window
  //    from stacking 8 identical scans as a retry storm — mirrors the upsert_jobs knobs.
  const matches = await client.rpc<MatchRow[]>(
    'match_new_jobs',
    { p_since: since, p_cutoff: cutoff },
    { timeoutMs: config.notify.matchTimeoutMs, retries: config.notify.matchRetries },
  );
  const digests = groupByUser(matches);
  log.info(`matched ${matches.length} (user, job) pair(s) across ${digests.length} user(s)`);

  if (digests.length === 0) {
    // A real run consumes the window even with nothing to send; a DRY run must
    // leave the watermark untouched, or repeated previews creep it forward and
    // starve a later real run of its candidates.
    if (!config.notify.dryRun) {
      await client.rpc('set_worker_state', { p_key: WORKER_KEY, p_at: cutoff });
    }
    return { matched: 0, users: 0, sent: 0, failed: 0, logged: 0, dryRun: config.notify.dryRun };
  }

  // 3. Dry run: show what would go out, change nothing, don't advance the
  //    watermark (so a real run still picks these up).
  if (config.notify.dryRun) {
    for (const d of digests) {
      const { subject } = renderDigest(d);
      log.info(`[dry-run] ${d.email}: "${subject}" (${d.jobs.length} job(s)) — not sent`);
    }
    log.warn('dry run — nothing sent, nothing logged, watermark unchanged');
    return {
      matched: matches.length,
      users: digests.length,
      sent: 0,
      failed: 0,
      logged: 0,
      dryRun: true,
    };
  }

  // 4. Send one digest per user, bounded by a small pool + Resend rate limit.
  //    Each user is sent THEN logged immediately (crash-safety, see header).
  const limiter = new RateLimiter(config.notify.maxReqPerMin);
  const results = await mapPool(digests, config.notify.concurrency, async (digest) => {
    const result = await sendOne(digest, limiter, digestIdempotencyKey(digest, since));
    // A log_notifications failure must not sink the pool: sendOne already never
    // throws, and Promise.all would abort the WHOLE run (holding the watermark) over
    // one user's bookkeeping. Worst case we re-send that user next run — where the
    // stable idempotency key makes Resend dedupe it.
    try {
      await logResult(client, result);
    } catch (err) {
      log.error(`logResult failed for ${digest.email}: ${(err as Error).message}`);
    }
    return result;
  });

  const sent = results.filter((r) => r.status === 'sent');
  const failed = results.filter((r) => r.status === 'failed');
  const logged = results.reduce((n, r) => n + r.digest.jobs.length, 0);

  // 5. Advance the watermark to min(cutoff, earliest first_seen_at among the FAILED
  //    digests' jobs) — one rule covering every outcome. It leaves the watermark just
  //    below the earliest still-owed job, so next run re-matches the users we failed
  //    to email, while the users already served in that range are suppressed by the
  //    status='sent' dedup anti-join (migration 0022/0031) — a failed recipient is
  //    never permanently dropped and nobody is emailed twice. All-sent collapses to
  //    the cutoff; a whole-run outage collapses back to ~`since` (i.e. a hold). Any
  //    residual re-send dedupes at Resend on the stable idempotency key. The CLI
  //    still exits non-zero on `failed > 0`.
  //    A failed job with an unparseable first_seen_at can't be ordered, so we hold at
  //    `since` (re-window everything) rather than risk stranding it past the cutoff.
  const failedFirstSeen = failed
    .flatMap((r) => r.digest.jobs.map((j) => Date.parse(j.first_seen_at)))
    .filter(Number.isFinite);
  const hasUnparseableFailed = failed.some((r) =>
    r.digest.jobs.some((j) => !Number.isFinite(Date.parse(j.first_seen_at))),
  );
  const advanceMs = hasUnparseableFailed
    ? Date.parse(since)
    : failedFirstSeen.length === 0
      ? Date.parse(cutoff)
      : Math.min(Date.parse(cutoff), ...failedFirstSeen);
  const watermark = new Date(advanceMs).toISOString();
  await client.rpc('set_worker_state', { p_key: WORKER_KEY, p_at: watermark });
  if (failed.length === 0) {
    log.info(`watermark advanced to ${watermark}`);
  } else {
    log.warn(
      `watermark set to ${watermark} (cutoff ${cutoff}): rewound to the earliest job still owed to ` +
        `${failed.length} failed digest(s) — those users are re-matched next run`,
    );
  }

  return {
    matched: matches.length,
    users: digests.length,
    sent: sent.length,
    failed: failed.length,
    logged,
    dryRun: false,
  };
}

/**
 * Resend Idempotency-Key for one digest: (recipient, job set, window LOWER bound).
 *
 * It must NOT depend on when we execute. sendEmail's fallback — a hash of the
 * rendered body — does: the body embeds today's date and relative "il y a N j"
 * labels, so a crash between SEND and LOG that reruns the same digest the next day
 * hashes differently and Resend delivers it twice. Keying on `since` (not cutoff /
 * now) fixes that: a held-window rerun reproduces the same `since` and the same job
 * set => same key => Resend dedupes; an advanced watermark or a bigger job set is a
 * genuinely different digest => different key => it sends (and can never 409, since
 * the body changed with the key).
 */
export function digestIdempotencyKey(digest: UserDigest, since: string): string {
  const fps = digest.jobs.map((j) => j.job_fingerprint).sort().join(',');
  return createHash('sha1').update(`${digest.email}|${fps}|${since}`).digest('hex');
}

async function sendOne(digest: UserDigest, limiter: RateLimiter, idempotencyKey: string): Promise<SendResult> {
  try {
    await limiter.acquire();
    const email = renderDigest(digest);
    const id = await sendEmail(digest.email, email, log, idempotencyKey);
    log.info(`sent ${digest.jobs.length} job(s) to ${digest.email} (resend id ${id})`);
    return { digest, status: 'sent', error: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    log.error(`failed to email ${digest.email}: ${msg}`);
    return { digest, status: 'failed', error: msg.slice(0, 500) };
  }
}

/** Record one digest's per-job rows in notifications (chunked, dedup-safe). */
async function logResult(client: ReturnType<typeof createRpcClient>, result: SendResult): Promise<void> {
  const rows = result.digest.jobs.map((j) => ({
    user_id: result.digest.userId,
    job_fingerprint: j.job_fingerprint,
    status: result.status,
    error: result.error,
  }));
  for (const batch of chunk(rows, 500)) {
    await client.rpc('log_notifications', { p_rows: batch });
  }
}

/** Group flat match rows into one digest per user (order preserved). */
function groupByUser(matches: MatchRow[]): UserDigest[] {
  const byUser = new Map<string, UserDigest>();
  for (const m of matches) {
    let d = byUser.get(m.user_id);
    if (!d) {
      d = { userId: m.user_id, email: m.email, fullName: m.full_name ?? null, jobs: [] };
      byUser.set(m.user_id, d);
    }
    d.jobs.push(m);
  }
  return [...byUser.values()];
}

/**
 * Run `fn` over `items` with at most `concurrency` in flight, preserving input
 * order in the result. A tiny pool so we don't fire hundreds of Resend calls at
 * once (the RateLimiter is the actual rate guard; this bounds in-flight memory).
 */
async function mapPool<T, R>(items: T[], concurrency: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return results;
}

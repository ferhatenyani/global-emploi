/**
 * Notification worker — outage-safety unit tests for the watermark policy and the
 * digest idempotency key.
 *
 * The watermark advances to min(cutoff, earliest first_seen_at among the FAILED
 * digests' jobs): all-sent => cutoff, partial => just below the earliest still-owed
 * job, whole-run outage => back to ~since (a hold). Already-sent users in the
 * rewound range are suppressed by the status='sent' dedup anti-join. See worker.ts
 * step 5 and migration 0022_notify_dedup_sent_only.sql.
 *
 * The Resend Idempotency-Key is supplied BY the worker (digestIdempotencyKey) so it
 * has no time-of-execution component; sendEmail's body-hash fallback is covered in
 * email.test.ts. Here the send path is mocked and records the key it was handed.
 *
 * The DB (createRpcClient) and the send path (./email) are mocked, so the test is
 * hermetic — no network, no Supabase, no Resend.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { MatchRow } from './types';

// Shared, per-test-mutable harness state (hoisted so the vi.mock factories below,
// which are hoisted to the top of the module, can close over it).
const h = vi.hoisted(() => ({
  // Per-fn RPC behavior for the current test.
  rpcHandlers: {} as Record<string, (params: Record<string, unknown>) => unknown>,
  // sendEmail behavior; default = succeed. Return a fake id or throw to fail.
  sendImpl: null as null | ((to: string) => Promise<string>),
  // Captured side effect: every set_worker_state call (watermark advance).
  setWatermarkCalls: [] as Record<string, unknown>[],
  // Captured (params, opts) of every match_new_jobs call — params carries the window
  // bounds (p_since/p_cutoff), opts the RPC timeout/retry bounding.
  matchCalls: [] as { params: Record<string, unknown>; opts: unknown }[],
  // Captured (to, idempotencyKey) of every sendEmail call.
  sendCalls: [] as { to: string; idempotencyKey: string | undefined }[],
  // Mutable so a test can exercise a non-zero safety lag; default 0 (no lag).
  cutoffLagMs: 0,
}));

vi.mock('../config', () => ({
  config: {
    store: {
      kind: 'supabase',
      supabaseUrl: 'https://example.supabase.co',
      supabaseServiceRoleKey: 'service-role-test-key',
    },
    notify: {
      dryRun: false,
      resendApiKey: 'resend-test-key',
      concurrency: 5,
      maxReqPerMin: 100_000, // high enough that the real RateLimiter never sleeps
      coldStartLookbackDays: 1,
      matchTimeoutMs: 120_000,
      matchRetries: 1,
      maxWindowDays: 7,
      maxJobsPerDigest: 8,
      appUrl: undefined,
      // Getter so a test can vary the lag between runs (the object is built once).
      get cutoffLagMs() {
        return h.cutoffLagMs;
      },
    },
  },
}));

vi.mock('../util/logger', () => ({
  createLogger: () => ({ info() {}, warn() {}, error() {}, debug() {} }),
}));

vi.mock('../util/supabaseRpc', () => ({
  createRpcClient: () => ({
    async rpc(fn: string, params: Record<string, unknown> = {}, opts?: unknown) {
      if (fn === 'set_worker_state') h.setWatermarkCalls.push(params);
      if (fn === 'match_new_jobs') h.matchCalls.push({ params, opts });
      const handler = h.rpcHandlers[fn];
      return handler ? handler(params) : null;
    },
  }),
}));

vi.mock('./email', () => ({
  renderDigest: (digest: { jobs: unknown[] }) => ({
    subject: `${digest.jobs.length} offre(s)`,
    html: '<p>x</p>',
    text: 'x',
  }),
  sendEmail: async (to: string, _email: unknown, _logger: unknown, idempotencyKey?: string) => {
    h.sendCalls.push({ to, idempotencyKey });
    return h.sendImpl ? h.sendImpl(to) : 'resend-id';
  },
}));

// Imported AFTER the mocks (vi.mock is hoisted, so this resolves to the mocked deps).
import { runNotificationWorker, digestIdempotencyKey } from './worker';

/** One match row; only the fields the worker actually reads need to be real. */
function row(userId: string, fingerprint: string, firstSeenAt = '2026-06-30T00:30:00.000Z'): MatchRow {
  return {
    user_id: userId,
    email: `${userId}@example.com`,
    full_name: 'Test User',
    job_fingerprint: fingerprint,
    title: 'Senior Engineer',
    company: 'Acme',
    city: null,
    country: null,
    is_remote: 'remote',
    source_name: 'remotive',
    source_url: null,
    posted_date: null,
    first_seen_at: firstSeenAt,
  };
}

/** The UserDigest the worker builds for `rows`, all of which must share a user. */
function digestOf(rows: MatchRow[]): { userId: string; email: string; fullName: string | null; jobs: MatchRow[] } {
  return { userId: rows[0]!.user_id, email: rows[0]!.email, fullName: rows[0]!.full_name ?? null, jobs: rows };
}

/** Wire up db_now / get_worker_state / match_new_jobs for one run. */
function configureRun(opts: { cutoff: string; since: string | null; matches: MatchRow[] }): void {
  h.rpcHandlers = {
    db_now: () => opts.cutoff,
    get_worker_state: () => opts.since,
    match_new_jobs: () => opts.matches,
    log_notifications: (params) => (params.p_rows as unknown[]).length,
  };
}

beforeEach(() => {
  h.rpcHandlers = {};
  h.sendImpl = null;
  h.setWatermarkCalls = [];
  h.matchCalls = [];
  h.sendCalls = [];
  h.cutoffLagMs = 0;
});

describe('runNotificationWorker — watermark advance policy', () => {
  const cutoff = '2026-06-30T01:00:00.000Z';
  const since = '2026-06-30T00:00:00.000Z';

  it('rewinds to the earliest failed job when every send failed (whole-run outage)', async () => {
    h.sendImpl = async () => {
      throw new Error('Resend 503 — service unavailable');
    };
    configureRun({
      cutoff,
      since,
      matches: [
        row('user-a', 'job-1', '2026-06-30T00:45:00.000Z'),
        row('user-b', 'job-2', '2026-06-30T00:15:00.000Z'), // earliest still-owed job
      ],
    });

    const summary = await runNotificationWorker();

    expect(summary.sent).toBe(0);
    expect(summary.failed).toBe(2);
    // Back below every owed job => the whole window is re-matched next run.
    expect(h.setWatermarkCalls).toHaveLength(1);
    expect(h.setWatermarkCalls[0]?.p_at).toBe('2026-06-30T00:15:00.000Z');
  });

  it('rewinds to the failed digest’s first_seen_at on partial success (no dropped recipient)', async () => {
    h.sendImpl = async (to) => {
      if (to.startsWith('user-b')) throw new Error('Resend 422 — bad recipient');
      return 'resend-id';
    };
    configureRun({
      cutoff,
      since,
      matches: [
        row('user-a', 'job-1', '2026-06-30T00:10:00.000Z'), // sent — its time must NOT pull the watermark
        row('user-b', 'job-2', '2026-06-30T00:40:00.000Z'), // failed — this one does
      ],
    });

    const summary = await runNotificationWorker();

    expect(summary.sent).toBe(1);
    expect(summary.failed).toBe(1);
    // min(cutoff, earliest FAILED first_seen_at). user-a is re-matched too, but its
    // status='sent' rows make the matcher's anti-join skip it — no double-send.
    expect(h.setWatermarkCalls).toHaveLength(1);
    expect(h.setWatermarkCalls[0]?.p_at).toBe('2026-06-30T00:40:00.000Z');
  });

  it('advances to the cutoff when a failed job’s first_seen_at is later than it', async () => {
    h.sendImpl = async () => {
      throw new Error('Resend 503');
    };
    // first_seen_at beyond the cutoff (clock skew) must never push the watermark
    // PAST the window we actually matched.
    configureRun({ cutoff, since, matches: [row('user-a', 'job-1', '2026-06-30T09:00:00.000Z')] });

    await runNotificationWorker();

    expect(h.setWatermarkCalls[0]?.p_at).toBe(cutoff);
  });

  it('holds at `since` when a failed job’s first_seen_at is unparseable', async () => {
    h.sendImpl = async () => {
      throw new Error('Resend 503');
    };
    configureRun({ cutoff, since, matches: [row('user-a', 'job-1', 'not-a-date')] });

    await runNotificationWorker();

    expect(h.setWatermarkCalls[0]?.p_at).toBe(since); // unorderable => re-window everything
  });

  it('IS advanced on an empty window (nothing matched)', async () => {
    configureRun({ cutoff, since, matches: [] });

    const summary = await runNotificationWorker();

    expect(summary.matched).toBe(0);
    expect(h.setWatermarkCalls).toHaveLength(1);
    expect(h.setWatermarkCalls[0]?.p_at).toBe(cutoff);
  });

  it('IS advanced when every send succeeded', async () => {
    configureRun({ cutoff, since, matches: [row('user-a', 'job-1'), row('user-b', 'job-2')] });

    const summary = await runNotificationWorker();

    expect(summary.sent).toBe(2);
    expect(summary.failed).toBe(0);
    expect(h.setWatermarkCalls).toHaveLength(1);
    expect(h.setWatermarkCalls[0]?.p_at).toBe(cutoff);
  });
});

describe('runNotificationWorker — cutoff safety lag', () => {
  const dbNow = '2026-06-30T01:00:00.000Z';
  const since = '2026-06-30T00:00:00.000Z';

  it('windows and advances on db_now − cutoffLagMs, not raw db_now', async () => {
    h.cutoffLagMs = 300_000; // 5 min
    const laggedCutoff = new Date(Date.parse(dbNow) - h.cutoffLagMs).toISOString();
    expect(laggedCutoff).toBe('2026-06-30T00:55:00.000Z'); // sanity: lag actually shifts it

    configureRun({ cutoff: dbNow, since, matches: [row('user-a', 'job-1')] });

    await runNotificationWorker();

    // The match window's upper bound is the lagged cutoff, so in-flight inserts
    // stamped just under raw db_now land in the NEXT window instead of vanishing.
    expect(h.matchCalls[0]?.params.p_cutoff).toBe(laggedCutoff);
    // And the watermark advances to the same lagged instant it matched up to.
    expect(h.setWatermarkCalls[0]?.p_at).toBe(laggedCutoff);
  });
});

describe('runNotificationWorker — match RPC bounding + window clamp', () => {
  const DAY = 86_400_000;
  const cutoff = '2026-06-30T01:00:00.000Z';

  it('calls match_new_jobs with a longer single-attempt budget (no retry storm)', async () => {
    configureRun({ cutoff, since: '2026-06-30T00:00:00.000Z', matches: [] });

    await runNotificationWorker();

    expect(h.matchCalls).toHaveLength(1);
    expect(h.matchCalls[0]?.opts).toEqual({ timeoutMs: 120_000, retries: 1 });
  });

  it('clamps a stale watermark to cutoff − maxWindowDays (not the unbounded window)', async () => {
    const stale = new Date(Date.parse(cutoff) - 60 * DAY).toISOString(); // way past the 7-day floor
    configureRun({ cutoff, since: stale, matches: [] });

    await runNotificationWorker();

    const expected = new Date(Date.parse(cutoff) - 7 * DAY).toISOString();
    expect(h.matchCalls[0]?.params.p_since).toBe(expected);
    expect(h.matchCalls[0]?.params.p_cutoff).toBe(cutoff);
  });

  it('does not clamp a fresh watermark (within the max window)', async () => {
    const fresh = new Date(Date.parse(cutoff) - 2 * DAY).toISOString(); // inside the 7-day floor
    configureRun({ cutoff, since: fresh, matches: [] });

    await runNotificationWorker();

    expect(h.matchCalls[0]?.params.p_since).toBe(fresh);
  });

  it('windows back coldStartLookbackDays when there is no stored watermark', async () => {
    configureRun({ cutoff, since: null, matches: [] });

    await runNotificationWorker();

    const expected = new Date(Date.parse(cutoff) - 1 * DAY).toISOString(); // coldStartLookbackDays = 1
    expect(h.matchCalls[0]?.params.p_since).toBe(expected);
  });

  // The lag (phase 2) and the clamp (phase 3) were developed on separate branches and
  // git merged them with NO conflict — so nothing but this test pins their composition.
  // Both ends of [since, cutoff) must be measured from the SAME clock: the LAGGED cutoff.
  // A refactor that re-reads db_now() for the floor would reintroduce a lag-sized skew
  // between the two ends and slip in silently; it fails here instead.
  it('measures the clamp floor from the LAGGED cutoff, not raw db_now', async () => {
    h.cutoffLagMs = 300_000; // 5 min; `cutoff` here plays the role of raw db_now
    const laggedCutoff = new Date(Date.parse(cutoff) - h.cutoffLagMs).toISOString();
    const stale = new Date(Date.parse(cutoff) - 60 * DAY).toISOString();
    configureRun({ cutoff, since: stale, matches: [] });

    await runNotificationWorker();

    expect(h.matchCalls[0]?.params.p_cutoff).toBe(laggedCutoff);
    expect(h.matchCalls[0]?.params.p_since).toBe(
      new Date(Date.parse(laggedCutoff) - 7 * DAY).toISOString(),
    );
  });
});

describe('digestIdempotencyKey', () => {
  const since = '2026-06-30T00:00:00.000Z';

  it('is stable for the same (email, job set, since) — regardless of job order', () => {
    const a = digestOf([row('user-a', 'job-1'), row('user-a', 'job-2')]);
    const b = digestOf([row('user-a', 'job-2'), row('user-a', 'job-1')]);

    expect(digestIdempotencyKey(a, since)).toBe(digestIdempotencyKey(b, since));
  });

  it('changes when the job set changes, and when the window lower bound moves', () => {
    const one = digestOf([row('user-a', 'job-1')]);
    const two = digestOf([row('user-a', 'job-1'), row('user-a', 'job-2')]);

    // A re-windowed, LARGER digest is a different email — it must send, not dedupe.
    expect(digestIdempotencyKey(two, since)).not.toBe(digestIdempotencyKey(one, since));
    // A new window (advanced watermark) is a new digest even for the same job.
    expect(digestIdempotencyKey(one, '2026-06-30T01:00:00.000Z')).not.toBe(
      digestIdempotencyKey(one, since),
    );
  });

  it('is what the worker hands the send path (no body-hash fallback, so no date drift)', async () => {
    const cutoff = '2026-06-30T01:00:00.000Z';
    const matches = [row('user-a', 'job-1'), row('user-a', 'job-2')];
    configureRun({ cutoff, since, matches });

    await runNotificationWorker();

    expect(h.sendCalls).toHaveLength(1);
    expect(h.sendCalls[0]?.idempotencyKey).toBe(digestIdempotencyKey(digestOf(matches), since));
  });
});

describe('runNotificationWorker — logResult isolation', () => {
  const cutoff = '2026-06-30T01:00:00.000Z';
  const since = '2026-06-30T00:00:00.000Z';

  it('does not abort the run when log_notifications rejects', async () => {
    configureRun({ cutoff, since, matches: [row('user-a', 'job-1'), row('user-b', 'job-2')] });
    h.rpcHandlers.log_notifications = () => {
      throw new Error('log_notifications: statement timeout');
    };

    const summary = await runNotificationWorker();

    // Both digests still went out and got counted...
    expect(summary.sent).toBe(2);
    expect(summary.failed).toBe(0);
    expect(h.sendCalls).toHaveLength(2);
    // ...and the watermark still advanced, instead of the whole run rejecting.
    expect(h.setWatermarkCalls).toHaveLength(1);
    expect(h.setWatermarkCalls[0]?.p_at).toBe(cutoff);
  });
});

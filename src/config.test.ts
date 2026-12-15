/**
 * config — env override tests. `config` is evaluated once at module load, so each
 * case sets process.env then re-imports the module via vi.resetModules().
 *
 * Covers the notify knobs that bound the matcher: the cutoff safety lag, and the
 * match RPC's timeout/retry/window ceilings.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';

/** Set env, re-import a fresh config module, and hand back its `config`. */
async function loadConfig(env: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
  vi.resetModules();
  return (await import('./config')).config;
}

const KEYS = [
  'NOTIFY_CUTOFF_LAG_MS',
  'NOTIFY_MATCH_TIMEOUT_MS',
  'NOTIFY_MATCH_RETRIES',
  'NOTIFY_MAX_WINDOW_DAYS',
  'UPSERT_BATCH_SIZE',
];

afterEach(() => {
  for (const k of KEYS) delete process.env[k];
  vi.resetModules();
});

describe('config.notify.cutoffLagMs', () => {
  it('defaults to 300_000ms (5 min)', async () => {
    const config = await loadConfig();
    expect(config.notify.cutoffLagMs).toBe(300_000);
  });

  it('is overridden by NOTIFY_CUTOFF_LAG_MS', async () => {
    const config = await loadConfig({ NOTIFY_CUTOFF_LAG_MS: '120000' });
    expect(config.notify.cutoffLagMs).toBe(120_000);
  });
});

describe('config.notify — match RPC bounding knobs', () => {
  it('defaults when unset', async () => {
    const config = await loadConfig();
    expect(config.notify.matchTimeoutMs).toBe(120_000);
    expect(config.notify.matchRetries).toBe(1);
    expect(config.notify.maxWindowDays).toBe(7);
  });

  it('honors NOTIFY_MATCH_TIMEOUT_MS / NOTIFY_MATCH_RETRIES / NOTIFY_MAX_WINDOW_DAYS overrides', async () => {
    const config = await loadConfig({
      NOTIFY_MATCH_TIMEOUT_MS: '90000',
      NOTIFY_MATCH_RETRIES: '3',
      NOTIFY_MAX_WINDOW_DAYS: '14',
    });
    expect(config.notify.matchTimeoutMs).toBe(90_000);
    expect(config.notify.matchRetries).toBe(3);
    expect(config.notify.maxWindowDays).toBe(14);
  });
});

/**
 * The batch size is the only lever against a server-side statement timeout
 * (57014) on upsert_jobs — the client cannot extend the server's
 * statement_timeout, so UPSERT_TIMEOUT_MS does not substitute for it.
 */
describe('config.store.upsertBatchSize', () => {
  it('defaults to 500 — unchanged from the hardcoded constant it replaced', async () => {
    const config = await loadConfig();
    expect(config.store.upsertBatchSize).toBe(500);
  });

  it('is overridden by UPSERT_BATCH_SIZE (the workflow sets 150)', async () => {
    const config = await loadConfig({ UPSERT_BATCH_SIZE: '150' });
    expect(config.store.upsertBatchSize).toBe(150);
  });

  it('throws on a value that would break batching, rather than degrading quietly', async () => {
    // 0 would make chunk() emit no batches (a silent no-op write); a negative or
    // non-numeric value is a typo. requirePositive is the same fail-loud guard the
    // other destructive knobs use.
    for (const bad of ['0', '-1', 'abc']) {
      await expect(loadConfig({ UPSERT_BATCH_SIZE: bad })).rejects.toThrow(/UPSERT_BATCH_SIZE/);
    }
  });
});

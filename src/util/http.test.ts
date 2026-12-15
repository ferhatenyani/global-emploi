import { describe, expect, it } from 'vitest';
import { computeRetryDelay } from './http';

// Retry-After has its own ceiling (retryAfterMaxMs, 5 min) separate from the
// jitter cap (maxBackoffMs, 20s). Only the Retry-After branch is deterministic
// (the fallback uses Math.random), so we assert that branch exactly and the
// fallback by bound.
const OPTS = { backoffMs: 1000, maxBackoffMs: 20_000, retryAfterMaxMs: 300_000 };

describe('computeRetryDelay', () => {
  it('honors a Retry-After under the ceiling verbatim', () => {
    expect(computeRetryDelay(60_000, 1, OPTS)).toBe(60_000);
  });

  it('caps a large Retry-After at retryAfterMaxMs, not maxBackoffMs', () => {
    expect(computeRetryDelay(600_000, 1, OPTS)).toBe(300_000);
  });

  it('falls back to backoff clamped to maxBackoffMs when Retry-After is absent', () => {
    const delay = computeRetryDelay(null, 8, OPTS);
    expect(delay).toBeLessThanOrEqual(OPTS.maxBackoffMs);
    expect(delay).toBeGreaterThan(0);
  });
});

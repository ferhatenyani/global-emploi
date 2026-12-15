/**
 * fetch:all — run-health evaluation.
 *
 * sweepSafe is stricter than healthy: the global staleness sweep expires jobs
 * not re-seen this run, and an errored source never bumped its jobs'
 * last_seen_at. So a run can be healthy overall (a real source landed data, exit
 * 0) yet NOT sweep-safe — the sweep must defer to the next clean run rather than
 * age out a windowed source's live jobs (Himalayas is ~94% of inventory and
 * relies solely on the sweep). This locks that gap in.
 */
import { describe, it, expect } from 'vitest';
import { evaluateRunHealth } from './fetch-all';
import type { RunSummary } from '../pipeline/runSource';

const MIN_WRITTEN = 100;

function summary(over: Partial<RunSummary> & Pick<RunSummary, 'source' | 'status'>): RunSummary {
  return {
    fetched: 0,
    valid: 0,
    invalid: 0,
    inserted: 0,
    updated: 0,
    expired: 0,
    duration_ms: 0,
    sample: [],
    ...over,
  };
}

describe('evaluateRunHealth', () => {
  it('an all-ok run is healthy AND sweep-safe', () => {
    const h = evaluateRunHealth(
      [
        summary({ source: 'himalayas', status: 'ok', fetched: 500, valid: 500, inserted: 500 }),
        summary({ source: 'remotive', status: 'ok', fetched: 50, valid: 50, inserted: 50 }),
      ],
      MIN_WRITTEN,
    );
    expect(h.healthy).toBe(true);
    expect(h.sweepSafe).toBe(true);
    expect(h.errored).toHaveLength(0);
  });

  it('healthy but NOT sweep-safe when a source errored yet total written clears the floor', () => {
    const h = evaluateRunHealth(
      [
        // Himalayas timed out → reported error, wrote nothing (last_seen_at not bumped).
        summary({ source: 'himalayas', status: 'error', fetched: 0, message: 'timed out' }),
        // A real source still landed plenty of data, so the run is not fatal.
        summary({ source: 'remotive', status: 'ok', fetched: 500, valid: 500, inserted: 500 }),
      ],
      MIN_WRITTEN,
    );
    expect(h.healthy).toBe(true); // exit 0 — partial degradation is tolerated
    expect(h.sweepSafe).toBe(false); // but the destructive sweep is deferred
    expect(h.errored.map((s) => s.source)).toEqual(['himalayas']);
  });

  it('an all-errored run is noneSucceeded (fatal)', () => {
    const h = evaluateRunHealth(
      [
        summary({ source: 'himalayas', status: 'error', message: 'timed out' }),
        summary({ source: 'remotive', status: 'error', message: '503' }),
      ],
      MIN_WRITTEN,
    );
    expect(h.noneSucceeded).toBe(true);
    expect(h.healthy).toBe(false);
    expect(h.sweepSafe).toBe(false);
  });
});

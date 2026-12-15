/**
 * Himalayas client — soft time budget.
 *
 * runSource races the whole run against a HARD wall-clock deadline and REJECTS
 * on timeout, which would discard every page already collected. Himalayas is
 * windowed (~94% of inventory, relies solely on the staleness sweep), so a
 * discarded run reports fetched=0 and lets a clean-looking sweep drain the
 * board. The client stops paging at a soft budget derived from that deadline so
 * the partial window is RETURNED, not thrown away. With a zero budget it must
 * still fetch page 0 (never return empty on the first page), then stop.
 *
 * config, the logger and getJson are mocked, so the test is hermetic.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../config', () => ({
  config: {
    pipeline: { sourceTimeoutMs: 600_000 },
    himalayas: { limit: 2, maxPages: 200, maxReqPerMin: 60 },
  },
}));
vi.mock('../../util/logger', () => ({
  createLogger: () => ({ info() {}, warn() {}, error() {}, debug() {} }),
}));

const getJson = vi.fn();
vi.mock('../../util/http', () => ({ getJson: (...args: unknown[]) => getJson(...args) }));

import { HimalayasClient } from './client';

/** A full page (jobs.length === limit) so paging never stops on a short page. */
const FULL_PAGE = { jobs: [{ guid: 'a' }, { guid: 'b' }] };

describe('HimalayasClient.fetchAll', () => {
  it('returns the first page and stops once the soft budget is exhausted', async () => {
    getJson.mockResolvedValue(FULL_PAGE);
    const out = await new HimalayasClient(0).fetchAll();

    // Page 0 always runs (out.length === 0 skips the budget check); page 1's
    // check trips on the zero budget, so we keep exactly the first page and
    // never throw.
    expect(getJson).toHaveBeenCalledTimes(1);
    expect(out).toHaveLength(2);
  });
});

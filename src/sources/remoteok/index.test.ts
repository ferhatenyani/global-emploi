import { describe, it, expect } from 'vitest';
import { remoteOkSource } from './index';

describe('remoteOkSource', () => {
  it('is windowed (fetchesCompleteSet=false) so per-run expiry is deferred to the sweep', () => {
    // /api returns only the newest ~100 listings with no pagination — one run is a
    // freshest window, not the complete active set, so markMissingAndExpire must NOT
    // run against it (see runSource: it skips instant expiry for capped sources).
    expect(remoteOkSource.fetchesCompleteSet).toBe(false);
  });
});

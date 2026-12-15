/**
 * Security regression: admin-side PostgREST interpolation gates.
 *
 * Byte-for-byte mirror of apps/web/lib/repos/_postgrest.security.test.ts —
 * the admin app has its own copy of the helpers (no shared package yet), so
 * every invariant must hold on both sides. When the shared package lands,
 * merge these tests into it.
 */
import { describe, expect, it } from 'vitest';
import { capLen, capList, escapeOrToken, FILTER_LIMITS, safeNumberLiteral } from './_postgrest';

describe('admin escapeOrToken', () => {
  it('collapses PostgREST metachars to space', () => {
    expect(escapeOrToken('a,b%c')).toBe('a b c');
  });
  it('returns empty on all-metachars input', () => {
    expect(escapeOrToken(',,,%%%')).toBe('');
  });
});

describe('admin safeNumberLiteral', () => {
  it('accepts finite numbers only', () => {
    expect(safeNumberLiteral(42)).toBe('42');
    expect(safeNumberLiteral(Number.NaN)).toBeNull();
    expect(safeNumberLiteral(Number.POSITIVE_INFINITY)).toBeNull();
    expect(safeNumberLiteral('42')).toBeNull();
  });
});

describe('admin capLen / capList', () => {
  it('capLen truncates over the max', () => {
    expect(capLen('abcdef', 3)).toBe('abc');
  });
  it('capList truncates over the max', () => {
    expect(capList([1, 2, 3, 4], 2)).toEqual([1, 2]);
  });
});

describe('admin FILTER_LIMITS — parity with web', () => {
  // Snapshot the admin numbers here. If they drift from the web app's copy,
  // the two apps will produce inconsistent DoS bounds. Bump both together.
  it('matches the documented shared limits', () => {
    expect(FILTER_LIMITS.QUERY_MAX_CHARS).toBe(200);
    expect(FILTER_LIMITS.LOCATION_MAX_CHARS).toBe(60);
    expect(FILTER_LIMITS.ARRAY_MAX_ITEMS).toBe(20);
    expect(FILTER_LIMITS.PAGE_SIZE_MAX).toBe(100);
  });
});

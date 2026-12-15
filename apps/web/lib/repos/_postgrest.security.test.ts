/**
 * Security regression: PostgREST-side interpolation gates.
 *
 * Every function under test lives on the CLIENT side of the
 * anon-key → PostgREST hop. If a regression turns one of these into an
 * identity function, unfiltered user input reaches the .or()/.filter() body
 * grammar or a JS-injection sink and RLS is the ONLY thing left protecting
 * the DB. Assertions are behavioural (what does the function *do* to a
 * hostile input) not structural (what does its regex look like), so the
 * check survives a refactor.
 *
 * Companion tests live at:
 *   - apps/admin/lib/repos/_postgrest.security.test.ts (byte-copy mirror)
 *   - apps/web/app/(app)/_lib/format.security.test.ts  (safeExternalUrl)
 *   - src/types.security.test.ts                       (source_url zod)
 */
import { describe, expect, it } from 'vitest';
import { capLen, capList, escapeOrToken, safeNumberLiteral } from './_postgrest';

describe('escapeOrToken — PostgREST .or() metachars', () => {
  it('collapses comma to space (would otherwise split .or() clauses)', () => {
    expect(escapeOrToken('a,b')).toBe('a b');
  });
  it('collapses percent to space (would otherwise inject an ilike wildcard)', () => {
    expect(escapeOrToken('foo%bar')).toBe('foo bar');
  });
  it('handles mixed metachars', () => {
    expect(escapeOrToken('a,b%c')).toBe('a b c');
  });
  it('returns empty when input is all metachars (caller drops)', () => {
    expect(escapeOrToken(',,,%%%')).toBe('');
  });
  it('trims surrounding whitespace', () => {
    expect(escapeOrToken('  hello  ')).toBe('hello');
  });
  it('leaves benign strings unchanged', () => {
    expect(escapeOrToken('paris')).toBe('paris');
  });
});

describe('safeNumberLiteral — finite-number-only', () => {
  it('accepts finite numbers', () => {
    expect(safeNumberLiteral(42)).toBe('42');
    expect(safeNumberLiteral(0)).toBe('0');
    expect(safeNumberLiteral(-1.5)).toBe('-1.5');
  });
  it('rejects NaN / Infinity', () => {
    expect(safeNumberLiteral(Number.NaN)).toBeNull();
    expect(safeNumberLiteral(Number.POSITIVE_INFINITY)).toBeNull();
    expect(safeNumberLiteral(Number.NEGATIVE_INFINITY)).toBeNull();
  });
  it('rejects non-number types (string, null, object)', () => {
    expect(safeNumberLiteral('42')).toBeNull();
    expect(safeNumberLiteral(null)).toBeNull();
    expect(safeNumberLiteral(undefined)).toBeNull();
    expect(safeNumberLiteral({})).toBeNull();
    expect(safeNumberLiteral([])).toBeNull();
  });
});

describe('capLen / capList — DDoS clamps', () => {
  it('capLen truncates over the max, leaves shorter alone', () => {
    expect(capLen('abcdef', 3)).toBe('abc');
    expect(capLen('abc', 5)).toBe('abc');
  });
  it('capList truncates over the max, returns empty for null/empty', () => {
    expect(capList([1, 2, 3, 4], 2)).toEqual([1, 2]);
    expect(capList([1], 5)).toEqual([1]);
    expect(capList([], 5)).toEqual([]);
    expect(capList(null, 5)).toEqual([]);
    expect(capList(undefined, 5)).toEqual([]);
  });
});

/**
 * Helpers for safely building PostgREST query fragments.
 *
 * PostgREST's `.or()` / `.filter()` arguments are NOT parameterized — the body
 * is a comma-separated list of `col.op.value` triples that the server parses as
 * its own grammar. Interpolating user input straight into that string is the
 * frontend-side equivalent of unparameterized SQL: a `%` or `,` in a free-text
 * filter changes the meaning of the WHOLE clause.
 *
 * Two helpers covering every interpolation site in this repo:
 *
 *   escapeOrToken(s):  collapse the two PostgREST .or() metacharacters
 *                      (`%`, `,`) to spaces and trim. Use BEFORE building an
 *                      `ilike.%X%` token. Empty after trimming => caller should
 *                      drop the token (returns '').
 *
 *   safeNumberLiteral(n): runtime-confirm a number really is a finite number
 *                         before stringifying it for `gte.N` / `lte.N` style
 *                         filters. Returns null when not safe, so the caller
 *                         can skip the predicate cleanly.
 */

export function escapeOrToken(value: string): string {
  return value.replace(/[%,]/g, ' ').trim();
}

export function safeNumberLiteral(n: unknown): string | null {
  if (typeof n !== 'number' || !Number.isFinite(n)) return null;
  return String(n);
}

// Cheap defense against filter-based slow-query amplification: a caller who
// pastes a 10 KB free-text query into `?query=…` would otherwise reach the
// tsvector search / ilike layer with a huge token. `capLen` truncates BEFORE
// the postgres round-trip. Callers should also drop the whole token if empty
// after `escapeOrToken`.
export function capLen(value: string, maxChars: number): string {
  if (value.length <= maxChars) return value;
  return value.slice(0, maxChars);
}

// Cap array-shaped filters (locations, sources, countries, …) at a sane
// cardinality so an attacker can't force one PostgREST call to build an
// `.or()` clause with 10 000 tokens.
export function capList<T>(list: readonly T[] | undefined | null, maxItems: number): T[] {
  if (!list || list.length === 0) return [];
  if (list.length <= maxItems) return list.slice();
  return list.slice(0, maxItems);
}

// Repo-wide defaults. Duplicated verbatim in apps/admin/lib/repos/_postgrest.ts
// (the two apps don't yet share a packages/* repos module). Bump either side
// only after bumping the other.
export const FILTER_LIMITS = {
  QUERY_MAX_CHARS: 200,
  LOCATION_MAX_CHARS: 60,
  ARRAY_MAX_ITEMS: 20,
  PAGE_SIZE_MAX: 100,
} as const;

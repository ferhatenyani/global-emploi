/**
 * Split an array into consecutive sub-arrays of at most `size` items. The last
 * chunk may be smaller. `size` must be >= 1. Used to bound request payload sizes
 * (bulk upserts) and URL lengths (batched `in.(...)` filters).
 */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  if (size < 1) throw new Error(`chunk size must be >= 1, got ${size}`);
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

import type { CanonicalJob } from '../types';
import type { Logger } from '../util/logger';

/** Normalize raw rows one at a time; a throw drops that row (logged), never the batch. */
export function normalizeRows<Raw>(
  raw: Raw[],
  normalizeOne: (r: Raw) => CanonicalJob,
  log: Logger,
  idOf?: (r: Raw) => string | number | undefined,
): CanonicalJob[] {
  const out: CanonicalJob[] = [];
  for (const r of raw) {
    try {
      out.push(normalizeOne(r));
    } catch (err) {
      log.warn(`normalize failed for ${idOf?.(r) ?? '?'}: ${(err as Error).message}`);
    }
  }
  return out;
}

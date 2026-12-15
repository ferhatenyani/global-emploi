import { createHash } from 'node:crypto';
import type { SourceName } from '../types';

/**
 * Stable, deterministic fingerprint for a job: sha1(source_name + ':' + external_id).
 *
 * - Stable: same (source, id) always yields the same fingerprint, so re-running
 *   a fetcher upserts instead of duplicating.
 * - Per-source by design (per the spec). Two genuinely-identical jobs that appear
 *   on two different sources will have two fingerprints; cross-source dedup is a
 *   separate concern intentionally left out of this phase.
 */
export function makeFingerprint(source: SourceName, externalId: string): string {
  return createHash('sha1').update(`${source}:${externalId}`).digest('hex');
}

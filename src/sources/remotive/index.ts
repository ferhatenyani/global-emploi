import type { ConfigCheck, SourceFetcher, SourceFetchResult } from '../types';
import { createLogger } from '../../util/logger';
import { normalizeRows } from '../normalizeRows';
import { RemotiveClient } from './client';
import { normalizeRemotive } from './normalize';

const log = createLogger('remotive');

/**
 * Remotive source. Free, no-auth, remote-only job board. No credentials, so
 * checkConfig always passes. NOTE: Remotive's ToS limits polling to ~4×/day and
 * the data is ~24h delayed — run this source daily, not on every pipeline pass.
 * Attribution is required wherever its jobs are displayed.
 */
export const remotiveSource: SourceFetcher = {
  name: 'remotive',

  checkConfig(): ConfigCheck {
    return { ok: true, missing: [] };
  },

  async run(): Promise<SourceFetchResult> {
    const client = new RemotiveClient();
    const { jobs: fetched, truncated } = await client.fetchAll();
    const jobs = normalizeRows(fetched, normalizeRemotive, log, (r) => r.id);
    const seenExternalIds = jobs.map((j) => j.source_external_id);
    // Remotive is a complete-set source, but a truncated response means this run
    // did NOT see everything live. Flag the run incomplete so the pipeline skips
    // per-run expiry — otherwise the unseen live jobs would be wrongly expired.
    if (truncated) {
      log.warn(
        `response truncated (${jobs.length} jobs) — skipping per-run expiry to avoid expiring unseen live jobs; raise REMOTIVE_LIMIT`,
      );
    }
    return { jobs, seenExternalIds, completeSet: !truncated };
  },
};

import { createLogger } from '../../util/logger';
import type { ConfigCheck, SourceFetcher, SourceFetchResult } from '../types';
import { normalizeRows } from '../normalizeRows';
import { JobicyClient } from './client';
import { normalizeJobicy } from './normalize';

const log = createLogger('jobicy');

/**
 * Jobicy source. Free, no-auth, remote-only job board. Since there are no
 * credentials, checkConfig always passes — the source is enabled by simply
 * being registered. CAPPED: each run pulls only the latest `count` (≤100) per
 * geo of a larger board, so it never sees the whole active set — hence
 * fetchesCompleteSet=false and reliance on the staleness sweep for expiry.
 */
export const jobicySource: SourceFetcher = {
  name: 'jobicy',
  fetchesCompleteSet: false,

  checkConfig(): ConfigCheck {
    return { ok: true, missing: [] };
  },

  async run(): Promise<SourceFetchResult> {
    const client = new JobicyClient();
    const fetched = await client.fetchAll();
    const jobs = normalizeRows(fetched, normalizeJobicy, log, (r) => r.id);
    const seenExternalIds = jobs.map((j) => j.source_external_id);
    return { jobs, seenExternalIds };
  },
};

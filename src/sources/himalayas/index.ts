import { createLogger } from '../../util/logger';
import type { ConfigCheck, SourceFetcher, SourceFetchResult } from '../types';
import { normalizeRows } from '../normalizeRows';
import { HimalayasClient } from './client';
import { normalizeHimalayas } from './normalize';

const log = createLogger('himalayas');

/**
 * Himalayas source. Free, no-auth, remote-only job board. No credentials, so
 * checkConfig always passes. CAPPED: each run pages a freshest window (~3.8k via
 * maxPages) of a ~91k board, so it never sees the whole active set — hence
 * fetchesCompleteSet=false and reliance on the staleness sweep for expiry.
 */
export const himalayasSource: SourceFetcher = {
  name: 'himalayas',
  fetchesCompleteSet: false,

  checkConfig(): ConfigCheck {
    return { ok: true, missing: [] };
  },

  async run(): Promise<SourceFetchResult> {
    const client = new HimalayasClient();
    const fetched = await client.fetchAll();
    const jobs = normalizeRows(fetched, normalizeHimalayas, log, (r) => r.guid);
    const seenExternalIds = jobs.map((j) => j.source_external_id);
    return { jobs, seenExternalIds };
  },
};

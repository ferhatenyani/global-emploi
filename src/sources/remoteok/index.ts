import { createLogger } from '../../util/logger';
import type { ConfigCheck, SourceFetcher, SourceFetchResult } from '../types';
import { normalizeRows } from '../normalizeRows';
import { RemoteOKClient } from './client';
import { normalizeRemoteOK } from './normalize';

const log = createLogger('remoteok');

/**
 * RemoteOK source. Free, no-auth (browser User-Agent required), remote-only job
 * board. No credentials, so checkConfig always passes. NOTE: RemoteOK's ToS
 * requires a DOFOLLOW backlink to the job URL and a "Remote OK" credit wherever
 * its listings are displayed.
 */
export const remoteOkSource: SourceFetcher = {
  name: 'remoteok',

  // RemoteOK's /api returns only the newest ~100 listings with no pagination (see
  // RemoteOKClient), so one run is a freshest WINDOW, not the complete active set.
  // Per-run markMissingAndExpire would expire live jobs that scrolled out of that
  // window — defer expiry to the 3-day staleness sweep (safe even if RemoteOK is in
  // fact complete).
  fetchesCompleteSet: false,

  checkConfig(): ConfigCheck {
    return { ok: true, missing: [] };
  },

  async run(): Promise<SourceFetchResult> {
    const client = new RemoteOKClient();
    const fetched = await client.fetchAll();
    const jobs = normalizeRows(fetched, normalizeRemoteOK, log, (r) => r.id);
    const seenExternalIds = jobs.map((j) => j.source_external_id);
    return { jobs, seenExternalIds };
  },
};

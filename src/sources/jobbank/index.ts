import { createLogger } from '../../util/logger';
import type { ConfigCheck, SourceFetcher, SourceFetchResult } from '../types';
import { normalizeRows } from '../normalizeRows';
import { JobBankFeedClient } from './feed';
import { normalizeJobBank } from './normalize';

const log = createLogger('jobbank');

/**
 * Canada Job Bank — the FOREIGN-CANDIDATE view (`fglo=1`), i.e. postings whose
 * employer accepts applicants with or without a valid Canadian work permit.
 * ARCHITECTURE.md §4f has the measurements and the route's rationale.
 *
 * ── Why the feed and not the open-data CSV ─────────────────────────────────
 * This source used to download the monthly open.canada.ca CSV. That route was
 * retired on 2026-08-24 after re-verification: the July 2026 file still has 65
 * columns with **no employer, no description, no posting URL and no visa
 * signal**, its ids share no key with the live site's, and the posting URLs the
 * normalizer synthesized from them return **HTTP 410 Gone**. It was domestic
 * listing metadata — structurally unable to serve this audience. The CSV reader
 * is in git history if the dataset ever gains an eligibility column.
 *
 * CAPPED: the feed is a rolling ~48h window over a much larger board (7,861
 * foreign-candidate postings live on 2026-08-24), so per-run "not seen =
 * expired" would expire nearly the whole source every run. fetchesCompleteSet
 * is false and expiry comes from the staleness sweep — which for this source
 * runs on its OWN window (EXPIRY_STALE_DAYS_BY_SOURCE, default 30d), because a
 * job leaves the 48h feed long before the employer closes the posting.
 */
export const jobBankSource: SourceFetcher = {
  name: 'job_bank',
  fetchesCompleteSet: false,

  checkConfig(): ConfigCheck {
    // Public endpoint, no credentials. The source is enabled by being registered.
    return { ok: true, missing: [] };
  },

  async run(): Promise<SourceFetchResult> {
    const entries = await new JobBankFeedClient().fetchAll();
    const jobs = normalizeRows(entries, normalizeJobBank, log, (e) => e.jobNumber);
    return { jobs, seenExternalIds: jobs.map((j) => j.source_external_id) };
  },
};

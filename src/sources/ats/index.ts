import type { ConfigCheck, SourceFetcher, SourceFetchResult } from '../types';
import { createLogger } from '../../util/logger';
import { ATS_COMPANIES } from './companies';
import { fetchAllCompanies } from './client';

const log = createLogger('ats');

/**
 * ATS source. One adapter over many companies' public Greenhouse/Lever/Ashby
 * job boards (no auth). The company list is in ./companies.ts — edit that to
 * control coverage. checkConfig only fails if the list is empty.
 */
export const atsSource: SourceFetcher = {
  name: 'ats',

  // Treated as windowed (not complete-set) ON PURPOSE: a company whose board
  // fails its fetch is absent from seenExternalIds, so per-run expiry would mark
  // all its jobs expired and revive them next run — churning expired_at every
  // cycle (the "flap"). Deferring to the staleness sweep means a transient
  // company failure that recovers within EXPIRY_STALE_DAYS never expires its
  // jobs, while a genuinely removed company still ages out. Cost: a truly-closed
  // req takes up to the sweep window to disappear instead of instantly — fine for
  // a curated visa-sponsor list.
  fetchesCompleteSet: false,

  checkConfig(): ConfigCheck {
    return ATS_COMPANIES.length > 0
      ? { ok: true, missing: [] }
      : { ok: false, missing: ['ATS company list (src/sources/ats/companies.ts is empty)'] };
  },

  async run(): Promise<SourceFetchResult> {
    const all = await fetchAllCompanies();
    // ATS boards list evergreen reqs with no posting date. The freshness gate KEEPS
    // null-date rows, and this source is windowed (re-seen every run), so the staleness
    // sweep never expires them either — a dateless req would pin itself in inventory
    // forever. Drop them here, at the seam, where the provider quirk is known.
    const jobs = all.filter((j) => j.posted_date !== null);
    const dropped = all.length - jobs.length;
    if (dropped > 0) log.info(`dropped ${dropped} posting(s) with no posting date`);
    const seenExternalIds = jobs.map((j) => j.source_external_id);
    return { jobs, seenExternalIds };
  },
};

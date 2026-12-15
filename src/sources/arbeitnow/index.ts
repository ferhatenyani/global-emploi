import { config } from '../../config';
import type { CanonicalJob } from '../../types';
import type { ConfigCheck, SourceFetcher, SourceFetchResult } from '../types';
import { ArbeitnowClient } from './client';
import { normalizeArbeitnow } from './normalize';

/**
 * Arbeitnow source. Free, no-auth Germany/EU + remote job board. Re-activated for
 * the VISA track: the per-job payload has no visa field, but the API honors the
 * server-side filter `?visa_sponsorship=true`, so we query that view and tag every
 * row visa:'sponsored'. Optionally also pulls the `?remote=true` view (default
 * off; those rows stay 'unknown' — see normalize.ts).
 *
 * Windowed: each filtered view is a freshest page-capped slice of a larger board,
 * so fetchesCompleteSet=false (per-run expiry would flap live jobs; the staleness
 * sweep is the expiry path).
 */
export const arbeitnowSource: SourceFetcher = {
  name: 'arbeitnow',
  fetchesCompleteSet: false,

  checkConfig(): ConfigCheck {
    if (!config.arbeitnow.fetchVisaSponsored && !config.arbeitnow.fetchRemote) {
      return { ok: false, missing: ['ARBEITNOW_VISA_SPONSORED or ARBEITNOW_REMOTE must be enabled'] };
    }
    return { ok: true, missing: [] };
  },

  async run(): Promise<SourceFetchResult> {
    const client = new ArbeitnowClient();
    // Dedup by slug across buckets; the visa-sponsored tag wins (set first), so a
    // job that is both sponsored AND remote keeps the stronger 'sponsored' signal.
    // That pairing is COMMON, not theoretical (96 shared slugs live on 2026-08-15),
    // and it is the case the sponsored-destination gate must not judge by the
    // employer's country — enforced in evaluateEligibility, covered by
    // src/eligibility/sponsored-gate.contract.test.ts.
    const bySlug = new Map<string, CanonicalJob>();

    if (config.arbeitnow.fetchVisaSponsored) {
      for (const job of await client.fetchFiltered('visa_sponsorship')) {
        bySlug.set(job.slug, normalizeArbeitnow(job, 'visa_sponsorship'));
      }
    }
    if (config.arbeitnow.fetchRemote) {
      for (const job of await client.fetchFiltered('remote')) {
        if (!bySlug.has(job.slug)) bySlug.set(job.slug, normalizeArbeitnow(job, 'remote'));
      }
    }

    const jobs = [...bySlug.values()];
    const seenExternalIds = jobs.map((j) => j.source_external_id);
    return { jobs, seenExternalIds };
  },
};

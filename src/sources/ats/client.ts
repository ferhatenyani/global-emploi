import type { CanonicalJob } from '../../types';
import { config } from '../../config';
import { createLogger } from '../../util/logger';
import { RateLimiter } from '../../util/throttle';
import { ATS_COMPANIES } from './companies';
import { fetchGreenhouse } from './providers/greenhouse';
import { fetchLever } from './providers/lever';
import { fetchAshby } from './providers/ashby';
import type { AtsCompany, AtsProvider } from './types';

const log = createLogger('ats:client');

type ProviderFetcher = (c: AtsCompany, limiter: RateLimiter) => Promise<CanonicalJob[]>;

const PROVIDERS: Record<AtsProvider, ProviderFetcher> = {
  greenhouse: fetchGreenhouse,
  lever: fetchLever,
  ashby: fetchAshby,
};

/**
 * Iterates the configured companies, dispatching each to its provider client.
 * One company failing (bad slug, 404, transient error) is logged and skipped so
 * a single bad entry never sinks the whole run.
 *
 * EXPIRY NOTE: jobs from a company that FAILS this run won't be in seenExternalIds.
 * The ATS source is declared windowed (fetchesCompleteSet=false, see ./index.ts),
 * so per-run expiry is skipped and the staleness sweep handles vanished jobs —
 * a transient company failure therefore can't flap its inventory expired/active.
 * The store's empty-seen guard still prevents any total wipe.
 */
export async function fetchAllCompanies(): Promise<CanonicalJob[]> {
  const limiter = new RateLimiter(config.ats.maxReqPerMin, 60_000);
  const out: CanonicalJob[] = [];

  for (const company of ATS_COMPANIES) {
    const fetcher = PROVIDERS[company.provider];
    if (!fetcher) {
      log.warn(`unknown provider "${company.provider}" for "${company.slug}" — skipping`);
      continue;
    }
    try {
      out.push(...(await fetcher(company, limiter)));
    } catch (err) {
      log.error(`${company.provider}/${company.slug} failed — skipping it`, (err as Error).message);
    }
  }

  log.info(`total ${out.length} jobs from ${ATS_COMPANIES.length} companies`);
  return out;
}

/** One company's probe outcome: how many postings its board returned, or why not. */
export interface AtsProbeResult {
  company: AtsCompany;
  /** Postings returned by the board this probe (0 = reachable but empty). */
  count: number;
  /** Set when the company's fetch threw (bad/renamed slug, 404, network). */
  error?: string;
}

/**
 * Re-probe every configured company WITHOUT writing to a store — the health
 * check behind `npm run probe:ats` and its scheduled workflow. ATS eligibility
 * is a per-EMPLOYER curated assertion (visaSponsor), so the curated slug staying
 * valid AND still carrying inventory is load-bearing: a renamed slug 404s and a
 * company that quietly stopped posting yields 0 rows, and either drifts the
 * source's accuracy silently. This surfaces both per company so the operator can
 * prune/replace ./companies.ts. Same per-company isolation as fetchAllCompanies.
 */
export async function probeAllCompanies(): Promise<AtsProbeResult[]> {
  const limiter = new RateLimiter(config.ats.maxReqPerMin, 60_000);
  const results: AtsProbeResult[] = [];

  for (const company of ATS_COMPANIES) {
    const fetcher = PROVIDERS[company.provider];
    if (!fetcher) {
      results.push({ company, count: 0, error: `unknown provider "${company.provider}"` });
      continue;
    }
    try {
      const jobs = await fetcher(company, limiter);
      results.push({ company, count: jobs.length });
    } catch (err) {
      results.push({ company, count: 0, error: (err as Error).message });
    }
  }

  return results;
}

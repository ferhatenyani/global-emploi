import { config } from '../../config';
import { createLogger } from '../../util/logger';
import { getJson } from '../../util/http';
import { RateLimiter } from '../../util/throttle';
import type { ArbeitnowJob, ArbeitnowResponse } from './types';

const log = createLogger('arbeitnow:client');

const BASE_URL = 'https://www.arbeitnow.com/api/job-board-api';

/** Server-side filter the API applies as `?<param>=true`. */
export type ArbeitnowFilter = 'visa_sponsorship' | 'remote';

/**
 * Arbeitnow client. No auth — a public Germany/EU + remote job board. Paginated
 * via ?page=N (~100/page). We page up to maxPages, stopping early on an empty
 * page or when meta says we've reached the last page. A token-bucket limiter
 * keeps the fan-out polite; util/http adds Retry-After-aware backoff.
 *
 * Eligibility comes from WHICH server-side filter we query (see config notes and
 * the normalizer): the per-job payload itself carries no visa/region signal.
 */
export class ArbeitnowClient {
  private readonly limiter = new RateLimiter(config.arbeitnow.maxReqPerMin, 60_000);

  private buildUrl(page: number, filter: ArbeitnowFilter): string {
    const url = new URL(BASE_URL);
    url.searchParams.set('page', String(page));
    url.searchParams.set(filter, 'true');
    return url.toString();
  }

  /** Fetch all pages of one server-side-filtered view (visa-sponsored or remote). */
  async fetchFiltered(filter: ArbeitnowFilter): Promise<ArbeitnowJob[]> {
    const out: ArbeitnowJob[] = [];

    for (let page = 1; page <= config.arbeitnow.maxPages; page++) {
      await this.limiter.acquire();
      const data = await getJson<ArbeitnowResponse>(this.buildUrl(page, filter), { logger: log });
      const jobs = data.data ?? [];
      out.push(...jobs);
      log.info(
        `[${filter}] page ${page}/${config.arbeitnow.maxPages} -> ${jobs.length} jobs (last≈${data.meta?.last_page ?? '?'})`,
      );

      if (jobs.length === 0) break; // ran out
      if (data.meta?.last_page !== undefined && page >= data.meta.last_page) break;
    }
    return out;
  }
}

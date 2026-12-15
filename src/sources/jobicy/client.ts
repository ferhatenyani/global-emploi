import { config } from '../../config';
import { createLogger } from '../../util/logger';
import { getJson } from '../../util/http';
import { RateLimiter } from '../../util/throttle';
import type { JobicyJob, JobicyResponse } from './types';

const log = createLogger('jobicy:client');

const BASE_URL = 'https://jobicy.com/api/v2/remote-jobs';

/**
 * Jobicy client. No auth — a public remote-only job board. The endpoint has no
 * pagination: one GET returns the latest `count` (≤50) jobs for the filters.
 * When JOBICY_GEOS lists several geos we issue one request per geo and dedup by
 * id. Jobicy asks callers to poll no more than hourly; a token-bucket limiter
 * keeps the in-run fan-out polite, and util/http adds Retry-After-aware backoff.
 */
export class JobicyClient {
  private readonly limiter = new RateLimiter(config.jobicy.maxReqPerMin, 60_000);

  private buildUrl(geo?: string): string {
    const url = new URL(BASE_URL);
    url.searchParams.set('count', String(config.jobicy.count));
    if (geo) url.searchParams.set('geo', geo);
    if (config.jobicy.industry) url.searchParams.set('industry', config.jobicy.industry);
    if (config.jobicy.tag) url.searchParams.set('tag', config.jobicy.tag);
    return url.toString();
  }

  private async fetchGeo(geo?: string): Promise<JobicyJob[]> {
    await this.limiter.acquire();
    const data = await getJson<JobicyResponse>(this.buildUrl(geo), { logger: log });
    const jobs = data.jobs ?? [];
    log.info(`geo=${geo ?? 'worldwide'} -> ${jobs.length} jobs`);
    return jobs;
  }

  /**
   * Fetch across all configured geos (or a single worldwide request when none),
   * deduping by Jobicy id. One geo failing is logged and skipped.
   */
  async fetchAll(): Promise<JobicyJob[]> {
    const geos = config.jobicy.geos.length > 0 ? config.jobicy.geos : [undefined];
    const byId = new Map<number, JobicyJob>();
    for (const geo of geos) {
      try {
        for (const job of await this.fetchGeo(geo)) byId.set(job.id, job);
      } catch (err) {
        log.error(`geo "${geo ?? 'worldwide'}" failed — skipping it`, (err as Error).message);
      }
    }
    return [...byId.values()];
  }
}

import { config } from '../../config';
import { createLogger } from '../../util/logger';
import { getJson } from '../../util/http';
import type { RemotiveJob, RemotiveResponse } from './types';

const log = createLogger('remotive:client');

const BASE_URL = 'https://remotive.com/api/remote-jobs';

/**
 * Remotive client. No auth — a public remote-only job board. The endpoint has no
 * pagination; one GET returns up to `limit` of the freshest jobs. Remotive's ToS
 * asks callers to poll AT MOST ~4×/day (data is ~24h delayed), so this issues a
 * single request per run — schedule the source daily, not on every pass.
 */
export class RemotiveClient {
  private buildUrl(): string {
    const url = new URL(BASE_URL);
    url.searchParams.set('limit', String(config.remotive.limit));
    if (config.remotive.category) url.searchParams.set('category', config.remotive.category);
    if (config.remotive.search) url.searchParams.set('search', config.remotive.search);
    return url.toString();
  }

  async fetchAll(): Promise<{ jobs: RemotiveJob[]; truncated: boolean }> {
    const data = await getJson<RemotiveResponse>(this.buildUrl(), { logger: log });
    const jobs = data.jobs ?? [];
    const total = data['total-job-count'];
    // Truncated if the board reports more jobs than we got back, or if we hit our
    // own `limit` (the single GET has no pagination — a full page is our ceiling,
    // not the source's). Either way this run did NOT see the complete active set.
    const truncated =
      (typeof total === 'number' && total > jobs.length) || jobs.length >= config.remotive.limit;
    log.info(`-> ${jobs.length} jobs (total≈${total ?? '?'})${truncated ? ' [truncated]' : ''}`);
    return { jobs, truncated };
  }
}

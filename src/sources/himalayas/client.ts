import { config } from '../../config';
import { createLogger } from '../../util/logger';
import { getJson } from '../../util/http';
import { RateLimiter } from '../../util/throttle';
import type { HimalayasJob, HimalayasResponse } from './types';

const log = createLogger('himalayas:client');

const BASE_URL = 'https://himalayas.app/jobs/api';

/**
 * Himalayas client. No auth — a public remote-only job board. Paginated via
 * ?limit=N&offset=M (limit is hard-capped at 20 by the API). We page by offset
 * up to maxPages, stopping early on a short/empty page or once offset reaches
 * totalCount. A token-bucket limiter keeps the fan-out polite; util/http adds
 * Retry-After-aware backoff.
 */
export class HimalayasClient {
  private readonly limiter = new RateLimiter(config.himalayas.maxReqPerMin, 60_000);

  /**
   * Soft time budget for paging. runSource races the whole run against a HARD
   * wall-clock deadline (config.pipeline.sourceTimeoutMs) and REJECTS on timeout,
   * which would discard every page already collected. Himalayas is windowed (~94%
   * of inventory, relies solely on the staleness sweep), so a timeout that reports
   * fetched=0 lets a clean-looking run drain the board. Stop paging at 80% of that
   * deadline instead — the partial window is RETURNED, not thrown away, and the
   * sweep stays safe because a short window is fine for a windowed source. Derived
   * from the pipeline deadline (no new knob); injectable for testing.
   */
  constructor(private readonly softBudgetMs = Math.round(config.pipeline.sourceTimeoutMs * 0.8)) {}

  private buildUrl(offset: number): string {
    const url = new URL(BASE_URL);
    url.searchParams.set('limit', String(config.himalayas.limit));
    url.searchParams.set('offset', String(offset));
    return url.toString();
  }

  async fetchAll(): Promise<HimalayasJob[]> {
    const out: HimalayasJob[] = [];
    const limit = config.himalayas.limit;
    const softDeadlineAt = Date.now() + this.softBudgetMs;

    for (let page = 0; page < config.himalayas.maxPages; page++) {
      if (out.length > 0 && Date.now() > softDeadlineAt) {
        log.warn(`soft time budget reached — returning ${out.length} jobs from ${page} page(s)`);
        break;
      }
      const offset = page * limit;
      await this.limiter.acquire();
      let data: HimalayasResponse;
      try {
        data = await getJson<HimalayasResponse>(this.buildUrl(offset), { logger: log });
      } catch (err) {
        // A late page failing must not discard the pages already collected. If we
        // have nothing yet (page 0 down), rethrow so the source reports 'error'
        // rather than silently looking empty; otherwise keep the partial window —
        // Himalayas is windowed (fetchesCompleteSet=false), so a short window is
        // safe and the staleness sweep handles the rest.
        if (out.length === 0) throw err;
        log.warn(`offset ${offset} failed (${(err as Error).message}) — keeping ${out.length} jobs collected so far`);
        break;
      }
      const jobs = data.jobs ?? [];
      out.push(...jobs);
      log.info(
        `offset ${offset} -> ${jobs.length} jobs (total≈${data.totalCount ?? '?'})`,
      );

      if (jobs.length < limit) break; // last page
      if (data.totalCount !== undefined && offset + limit >= data.totalCount) break;
    }
    return out;
  }
}

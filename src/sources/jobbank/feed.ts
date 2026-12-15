import { config } from '../../config';
import { createLogger } from '../../util/logger';
import { requestWithRetry } from '../../util/http';
import { sleep } from '../../util/throttle';
import { parseJobBankFeed } from './parse';
import type { JobBankFeedEntry } from './types';

const log = createLogger('jobbank:feed');

/**
 * Fixed endpoint — deliberately a module constant, not config. Every other knob
 * for this source is env-tunable, but the host is what makes an outbound request
 * safe: leaving it configurable would turn a compromised/typo'd env var into an
 * SSRF primitive on a process that holds the service-role key. buildFeedUrl also
 * re-asserts the host after building, so a future refactor can't quietly widen it.
 */
const FEED_URL = 'https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed';
const FEED_HOST = 'www.jobbank.gc.ca';

/**
 * `fglo=1` is the whole reason this source exists: Job Bank's own filter for
 * postings whose employer accepts candidates "with or without a valid Canadian
 * work permit". Without it the feed is domestic inventory our audience cannot
 * take (ARCHITECTURE.md §4f). It is NOT configurable.
 */
const FOREIGN_CANDIDATE_PARAM = ['fglo', '1'] as const;

/**
 * Measured ceiling on entries in one response (2026-08-24): an unfiltered feed
 * returns exactly 100, and `rows`/`page`/`fage` are all ignored. Hitting it means
 * the response was truncated and we are silently missing postings — the trigger
 * for the province fan-out below.
 */
export const FEED_MAX_ENTRIES = 100;

/** The 13 provinces/territories, used only to shard a saturated response. */
const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

/** Response-body ceiling. A ~75-entry feed is ~38 KB; 8 MB is a runaway guard. */
const MAX_BODY_BYTES = 8 * 1024 * 1024;

export interface FeedQuery {
  /** Optional `searchstring` — the only server-side way to shape the job mix. */
  query?: string;
  /** Optional `fprov` shard (two-letter province code). */
  province?: string;
}

/**
 * Build a feed URL from a whitelisted set of parameters. Values go through
 * URLSearchParams (encoded, never concatenated), and the result is re-checked
 * against the expected origin before it is returned.
 */
export function buildFeedUrl({ query, province }: FeedQuery = {}): string {
  const url = new URL(FEED_URL);
  url.searchParams.set(...FOREIGN_CANDIDATE_PARAM);
  url.searchParams.set('sort', 'D'); // newest first — the window we actually want
  const q = (query ?? '').trim();
  if (q) url.searchParams.set('searchstring', q);
  const prov = (province ?? '').trim().toUpperCase();
  if (prov) {
    if (!PROVINCES.includes(prov)) throw new Error(`Job Bank: unknown province code "${province}"`);
    url.searchParams.set('fprov', prov);
  }

  if (url.protocol !== 'https:' || url.hostname !== FEED_HOST) {
    throw new Error(`Job Bank: refusing to fetch off-host URL ${url.origin}`);
  }
  return url.toString();
}

/**
 * Job Bank feed client. No credentials — a public endpoint.
 *
 * Politeness is a hard requirement here, not a nicety: `robots.txt` sets
 * `Crawl-delay: 5` and the site rejects a default client User-Agent outright, so
 * we space requests by that delay and send an identifying UA.
 */
export class JobBankFeedClient {
  private lastRequestAt = 0;

  private async fetchOne(target: FeedQuery): Promise<JobBankFeedEntry[]> {
    await this.respectCrawlDelay();
    const url = buildFeedUrl(target);
    const res = await requestWithRetry(url, {
      logger: log,
      timeoutMs: config.jobBank.timeoutMs,
      headers: {
        // Job Bank 403s/blocks unidentified clients; a descriptive UA is also
        // what lets their operators contact us instead of silently blocking.
        'user-agent': config.jobBank.userAgent,
        accept: 'application/atom+xml, application/xml;q=0.9',
      },
    });

    const declared = Number(res.headers.get('content-length'));
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      throw new Error(`Job Bank feed: response too large (${declared} bytes)`);
    }
    const body = await res.text();
    if (body.length > MAX_BODY_BYTES) {
      throw new Error(`Job Bank feed: response too large (${body.length} chars)`);
    }

    const entries = parseJobBankFeed(body);
    log.info(`${describe(target)} -> ${entries.length} entr(ies)`);
    return entries;
  }

  /** Space requests by robots.txt's Crawl-delay, measured from the last send. */
  private async respectCrawlDelay(): Promise<void> {
    const wait = config.jobBank.crawlDelayMs - (Date.now() - this.lastRequestAt);
    if (this.lastRequestAt > 0 && wait > 0) await sleep(wait);
    this.lastRequestAt = Date.now();
  }

  /**
   * Fetch every configured query, deduped by job number.
   *
   * One national request covers the whole country. If a response comes back at
   * FEED_MAX_ENTRIES it was truncated, so that query is re-fetched sharded by
   * province — each shard is far below the ceiling, so the union is complete.
   * Sharding on demand keeps the ordinary run at one request instead of 13.
   *
   * A failing query is logged and skipped, never fatal: partial inventory is
   * fine for a windowed source (the staleness sweep owns expiry), and
   * `runSource` isolates the source anyway.
   */
  async fetchAll(): Promise<JobBankFeedEntry[]> {
    const queries: Array<string | undefined> =
      config.jobBank.queries.length > 0 ? config.jobBank.queries : [undefined];
    const byJobNumber = new Map<string, JobBankFeedEntry>();

    for (const query of queries) {
      try {
        const entries = await this.fetchOne({ query });
        if (entries.length >= FEED_MAX_ENTRIES) {
          log.warn(
            `${describe({ query })} hit the ${FEED_MAX_ENTRIES}-entry ceiling — response was ` +
              'truncated; re-fetching sharded by province',
          );
          for (const province of PROVINCES) {
            try {
              for (const e of await this.fetchOne({ query, province })) byJobNumber.set(e.jobNumber, e);
            } catch (err) {
              log.error(`province ${province} failed — skipping it`, (err as Error).message);
            }
          }
        }
        for (const e of entries) byJobNumber.set(e.jobNumber, e);
      } catch (err) {
        log.error(`${describe({ query })} failed — skipping it`, (err as Error).message);
      }
    }

    return [...byJobNumber.values()];
  }
}

function describe({ query, province }: FeedQuery): string {
  const parts = [query ? `query="${query}"` : 'all postings'];
  if (province) parts.push(`prov=${province}`);
  return parts.join(' ');
}

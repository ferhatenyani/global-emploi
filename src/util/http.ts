import { setTimeout as sleep } from 'node:timers/promises';
import type { Logger } from './logger';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
    public readonly body: string,
  ) {
    // Use the query-stripped URL in the message: an API may carry credentials in
    // the query string, and this message is what gets logged (logger.ts) and
    // persisted (ingestion_runs.message) on failure. The full URL is still
    // available on `this.url` for programmatic use.
    super(`HTTP ${status} for ${shortUrl(url)}: ${body.slice(0, 300)}`);
    this.name = 'HttpError';
  }
}

export interface RequestOptions extends RequestInit {
  /** Max attempts including the first. Default env HTTP_MAX_RETRIES or 8. */
  retries?: number;
  /** Base delay for exponential backoff in ms. Default env HTTP_BACKOFF_MS or 1000. */
  backoffMs?: number;
  /** Cap on a single backoff wait. Default env HTTP_MAX_BACKOFF_MS or 20000. */
  maxBackoffMs?: number;
  /** Cap on an explicit Retry-After wait. Default env RETRY_AFTER_MAX_MS or 300000 (5 min). */
  retryAfterMaxMs?: number;
  /** Per-attempt timeout in ms (default 30s). */
  timeoutMs?: number;
  logger?: Logger;
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504]);

// Defaults are env-tunable so a flaky local network can be made to ride out
// longer bursts of connection resets/timeouts without touching code.
const DEFAULT_RETRIES = envInt('HTTP_MAX_RETRIES', 8);
const DEFAULT_BACKOFF_MS = envInt('HTTP_BACKOFF_MS', 1000);
const DEFAULT_MAX_BACKOFF_MS = envInt('HTTP_MAX_BACKOFF_MS', 20_000);
const DEFAULT_RETRY_AFTER_MAX_MS = envInt('RETRY_AFTER_MAX_MS', 300_000);

function envInt(key: string, fallback: number): number {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * Core retry loop: per-attempt timeout, exponential backoff with jitter, and
 * Retry-After awareness (important for rate-limited boards' 429s). Throws HttpError on a
 * non-retryable status or after exhausting retries. Built on the global fetch
 * (Node 18+), so no extra HTTP dependency.
 *
 * `consume` runs INSIDE the loop on the `res.ok` path, so consuming the body
 * (e.g. `res.json()`) is part of the attempt: a 200 carrying a non-JSON body
 * (Cloudflare/captcha/maintenance HTML) throws here and is retried like any
 * transient failure rather than escaping past the retry layer. The per-attempt
 * timeout therefore also bounds body consumption (timer cleared in `finally`).
 */
async function withRetry<T>(
  url: string,
  opts: RequestOptions,
  consume: (res: Response) => Promise<T>,
): Promise<T> {
  const {
    retries = DEFAULT_RETRIES,
    backoffMs = DEFAULT_BACKOFF_MS,
    maxBackoffMs = DEFAULT_MAX_BACKOFF_MS,
    retryAfterMaxMs = DEFAULT_RETRY_AFTER_MAX_MS,
    timeoutMs = 30_000,
    logger,
    ...init
  } = opts;
  let lastErr: unknown;

  for (let attempt = 1; attempt <= retries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });

      if (!res.ok) {
        const retryable = RETRYABLE_STATUS.has(res.status);
        if (!retryable || attempt === retries) {
          const body = await safeText(res);
          throw new HttpError(res.status, url, body);
        }

        // Respect Retry-After (seconds or HTTP-date) when present, else backoff.
        // Retry-After gets its OWN ceiling (retryAfterMaxMs, 5 min) — clamping it to
        // the jitter cap (maxBackoffMs, 20s) would ignore a server asking for 60s and
        // hammer it up to `retries` times, escalating a soft rate-limit toward a ban.
        // A hostile/buggy `Retry-After: 86400` is still capped, just at 5 min not 20s.
        const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
        const delay = computeRetryDelay(retryAfter, attempt, { backoffMs, maxBackoffMs, retryAfterMaxMs });
        logger?.warn(`HTTP ${res.status} on ${shortUrl(url)} — retry ${attempt}/${retries - 1} in ${delay}ms`);
        await sleep(delay);
        continue;
      }

      return await consume(res);
    } catch (err) {
      lastErr = err;
      if (err instanceof HttpError) throw err; // non-retryable status: bubble unchanged
      // Network error / timeout / body-parse failure — retry unless out of attempts.
      if (attempt === retries) break;
      const delay = backoffWithJitter(backoffMs, attempt, maxBackoffMs);
      logger?.warn(`Request error on ${shortUrl(url)} (${(err as Error).message}) — retry ${attempt}/${retries - 1} in ${delay}ms`);
      await sleep(delay);
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(`Request failed: ${shortUrl(url)}`);
}

export function requestWithRetry(url: string, opts: RequestOptions = {}): Promise<Response> {
  return withRetry(url, opts, async (res) => res);
}

/** Convenience wrapper returning parsed JSON. */
export async function getJson<T = unknown>(url: string, opts: RequestOptions = {}): Promise<T> {
  return withRetry<T>(url, opts, async (res) => (await res.json()) as T);
}

/**
 * Delay before the next retry. When the server sent a Retry-After (already in ms),
 * honor it up to `retryAfterMaxMs`; otherwise fall back to jittered exponential
 * backoff clamped to `maxBackoffMs`. Split out so the Retry-After branch — the
 * deterministic one — is unit-testable without the Math.random jitter.
 */
export function computeRetryDelay(
  retryAfterMs: number | null,
  attempt: number,
  { backoffMs, maxBackoffMs, retryAfterMaxMs }: { backoffMs: number; maxBackoffMs: number; retryAfterMaxMs: number },
): number {
  return retryAfterMs != null
    ? Math.min(retryAfterMs, retryAfterMaxMs) // respect the server, up to 5 min
    : Math.min(backoffWithJitter(backoffMs, attempt, maxBackoffMs), maxBackoffMs);
}

function backoffWithJitter(base: number, attempt: number, maxMs: number): number {
  const exp = Math.min(base * 2 ** (attempt - 1), maxMs);
  return Math.round(exp + Math.random() * base);
}

function parseRetryAfter(value: string | null): number | null {
  if (!value) return null;
  const asNum = Number(value);
  if (Number.isFinite(asNum)) return asNum * 1000;
  const asDate = Date.parse(value);
  if (Number.isFinite(asDate)) return Math.max(0, asDate - Date.now());
  return null;
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '<no body>';
  }
}

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return url;
  }
}

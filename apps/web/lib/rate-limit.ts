/**
 * Rate-limit primitives for Route Handlers.
 *
 * Exposed:
 *   - `checkBucket({ key, windowMs, max })`  — general-purpose fixed-window
 *   - `sameOrigin(req)`                       — CSRF-adjacent host check
 *   - `checkBodySize(req, maxBytes)`          — cheap Content-Length gate
 *   - `callerIp(req)`                          — proxy-aware caller IP
 *
 * STATE MODEL — INTENTIONAL LIMITATION
 *   Storage is IN-MEMORY, scoped to a single Node process. Two consequences
 *   the caller MUST accept before using this:
 *     1. Multi-instance deployment ⇒ a caller gets `N × max` effective
 *        attempts (one bucket per replica).
 *     2. A process restart clears every bucket.
 *
 *   This is CORRECT for the current single-instance JobMarket deployment.
 *   Do NOT paper over it with random workarounds (e.g. cookie-based counters,
 *   sticky sessions) — those add complexity without solving the shared-state
 *   problem. If/when we scale horizontally, swap the BODY of `checkBucket` to
 *   `@upstash/ratelimit` + Upstash Redis / Vercel KV. The signature and every
 *   call site above stay identical, so the migration is one file. Until then,
 *   the primary defense on a bursty attack is Supabase's own auth rate limits
 *   + the Max-rows/statement_timeout caps at the PostgREST edge.
 */

type BucketEntry = { count: number; resetAt: number };

// One Map per (route × dimension) so callers don't have to worry about key
// collisions across endpoints. E.g. "delete:uid=X" and "status:uid=X" live
// in separate stores.
const stores = new Map<string, Map<string, BucketEntry>>();

function getStore(namespace: string): Map<string, BucketEntry> {
  let s = stores.get(namespace);
  if (!s) {
    s = new Map();
    stores.set(namespace, s);
  }
  return s;
}

export interface CheckArgs {
  /** Unique namespace per route/dimension pair. Keeps buckets isolated. */
  namespace: string;
  /** Identity within the namespace — a uid, an IP, an email hash. */
  key: string;
  /** Fixed window in ms. */
  windowMs: number;
  /** Max requests per window. Requests beyond this are rejected. */
  max: number;
}

export type CheckResult = { ok: true } | { ok: false; retryAfter: number };

export function checkBucket({ namespace, key, windowMs, max }: CheckArgs): CheckResult {
  const store = getStore(namespace);
  const now = Date.now();
  const bucket = store.get(key);
  if (!bucket || bucket.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
    // Soft cap so a hot process can't grow the Map unboundedly. FIFO eviction
    // is fine — the evicted entry's caller just gets a fresh window next hit.
    if (store.size > 4096) {
      const oldest = store.keys().next().value;
      if (oldest) store.delete(oldest);
    }
    return { ok: true };
  }
  if (bucket.count >= max) {
    return { ok: false, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  bucket.count += 1;
  return { ok: true };
}

/**
 * Extract a caller IP from proxy headers. Vercel and Fly both set
 * `x-forwarded-for` (comma-separated when chained). `x-real-ip` is the
 * Fly/nginx variant. Fallback to a synthetic constant so a caller without
 * either header gets rate-limited as ONE bucket (still better than
 * skipping the check).
 */
export function callerIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0]!.trim();
  const xreal = req.headers.get('x-real-ip');
  if (xreal) return xreal.trim();
  return 'unknown';
}

/**
 * Defense-in-depth CSRF guard. SameSite=Lax on the auth cookie already blocks
 * cross-site POST cookies; this is the second layer so a future SDK default
 * flip can't silently open every mutating route.
 */
export function sameOrigin(req: Request): boolean {
  const host = req.headers.get('host');
  if (!host) return false;
  const origin = req.headers.get('origin');
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }
  const referer = req.headers.get('referer');
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Read `Content-Length` and reject bodies over `maxBytes`. Cheaper than
 * calling `req.json()` on a 4 MB blob when the route only consumes ~50 B.
 * Returns null on OK; a NextResponse-shaped { error, status } on reject.
 */
export function checkBodySize(req: Request, maxBytes: number): { error: string } | null {
  const raw = req.headers.get('content-length');
  if (!raw) return null; // no header — let route handler decide (Next caps at 4 MB by default)
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return { error: 'invalid content-length' };
  if (n > maxBytes) return { error: 'payload too large' };
  return null;
}

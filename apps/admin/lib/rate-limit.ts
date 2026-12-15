/**
 * Rate-limit primitives for Route Handlers. Mirror of apps/web/lib/rate-limit.ts.
 * Kept in-app rather than in packages/* because each app is a separate Next.js
 * deployment — sharing state across them would need a real store anyway.
 *
 * State model, tradeoffs, and the Upstash migration plan are documented in
 * apps/web/lib/rate-limit.ts. Read that file before touching bucket sizing or
 * before adding a new gated route.
 */

type BucketEntry = { count: number; resetAt: number };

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
  namespace: string;
  key: string;
  windowMs: number;
  max: number;
}

export type CheckResult = { ok: true } | { ok: false; retryAfter: number };

export function checkBucket({ namespace, key, windowMs, max }: CheckArgs): CheckResult {
  const store = getStore(namespace);
  const now = Date.now();
  const bucket = store.get(key);
  if (!bucket || bucket.resetAt <= now) {
    store.set(key, { count: 1, resetAt: now + windowMs });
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

export function callerIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0]!.trim();
  const xreal = req.headers.get('x-real-ip');
  if (xreal) return xreal.trim();
  return 'unknown';
}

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

export function checkBodySize(req: Request, maxBytes: number): { error: string } | null {
  const raw = req.headers.get('content-length');
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return { error: 'invalid content-length' };
  if (n > maxBytes) return { error: 'payload too large' };
  return null;
}

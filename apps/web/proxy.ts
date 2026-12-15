import type { NextRequest } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { updateSession } from '@/lib/supabase/middleware';
import { routing } from '@/i18n/routing';

// next-intl handles locale detection/routing. When a request needs a locale
// redirect (e.g. cookie says `en` but URL has no prefix), intl returns a 3xx
// and we honor it before doing any auth work. Otherwise auth/session runs on
// the (locale-aware) URL and its response wins — we just copy over the
// NEXT_LOCALE cookie intl may have set.
const intlMiddleware = createIntlMiddleware(routing);

export async function proxy(request: NextRequest) {
  const intlResponse = intlMiddleware(request);

  // A `location` header means intl wants to redirect (e.g. cookie-driven
  // /en for a non-default-locale visitor hitting `/`). Return it as-is;
  // session refresh runs on the follow-up request.
  if (intlResponse.headers.get('location')) {
    return intlResponse;
  }

  const sessionResponse = await updateSession(request);

  // ─── Merge intl's routing signals into sessionResponse ──────────────────
  //
  // Both updateSession() and intlMiddleware() may call NextResponse.next()
  // with a `request: { headers }` bag; internally that produces:
  //   - `x-middleware-override-headers`  — comma-separated list of names
  //   - `x-middleware-request-<name>`    — the value for each override
  //
  // Naively copying intl's `x-middleware-override-headers` would clobber the
  // one updateSession set for CSP nonce / Content-Security-Policy, so we
  // merge the two lists and preserve every per-name `x-middleware-request-*`
  // from both sides.
  //
  // Locale mechanics: intl sets `x-middleware-request-x-next-intl-locale`
  // (or similar), which is how the downstream request tells getRequestConfig
  // which locale to load messages for. Drop that and `getMessages()` silently
  // falls back to defaultLocale — `dir`/`lang` still switch (they're derived
  // from the URL segment inside the layout), but every translated string
  // renders in French even under `/en/*` and `/ar/*`.

  function parseList(h: string | null): string[] {
    return h ? h.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean) : [];
  }

  const intlOverrides = parseList(intlResponse.headers.get('x-middleware-override-headers'));
  const sessionOverrides = parseList(sessionResponse.headers.get('x-middleware-override-headers'));

  for (const name of intlOverrides) {
    const value = intlResponse.headers.get(`x-middleware-request-${name}`);
    if (value !== null) {
      sessionResponse.headers.set(`x-middleware-request-${name}`, value);
    }
  }

  const merged = Array.from(new Set([...sessionOverrides, ...intlOverrides]));
  if (merged.length > 0) {
    sessionResponse.headers.set('x-middleware-override-headers', merged.join(','));
  }

  // Rewrite (routes `/` → `/[locale]/page.tsx` under `as-needed` prefix).
  const rewrite = intlResponse.headers.get('x-middleware-rewrite');
  if (rewrite) sessionResponse.headers.set('x-middleware-rewrite', rewrite);

  // Any additional next-intl-owned headers.
  for (const [key, value] of intlResponse.headers) {
    if (key.toLowerCase().startsWith('x-next-intl-')) {
      sessionResponse.headers.set(key, value);
    }
  }

  // Carry any locale cookie intl set (e.g. first-visit detection) onto the
  // final response so subsequent requests don't re-detect.
  intlResponse.cookies.getAll().forEach((c) => {
    sessionResponse.cookies.set(c);
  });

  return sessionResponse;
}

export const config = {
  matcher: [
    // Run on all paths except static assets, images, media (video), and the
    // Next.js internals. `.mp4/.webm/.mp3` are excluded so range-request byte
    // fetches don't take a Supabase auth roundtrip each — browsers fire many
    // small range requests when streaming <video>, and each one triggering
    // getUser() would visibly stall playback and mask asset-load errors as
    // "network idle".
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm|mp3|wav|ogg)$).*)',
  ],
};

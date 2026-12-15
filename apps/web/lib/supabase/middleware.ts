import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { routing } from '@/i18n/routing';

// Routes that require a signed-in user. Anything not in this list is public
// (marketing, auth, legal, callbacks). The route-group folder `(app)` is
// stripped from the URL by Next.js, so we match on the resulting path.
const PROTECTED_PREFIXES = [
  '/jobs',
  '/saved',
  '/notifications',
  '/profile',
  '/settings',
  '/onboarding',
];

// Non-default locale prefixes. Default locale (fr) is un-prefixed, so `/jobs`
// still resolves to the French protected route. `/en/jobs` and `/ar/jobs`
// carry the prefix which we strip before running PROTECTED_PREFIXES checks
// and re-attach when redirecting to /login.
const PREFIXED_LOCALES: readonly string[] = routing.locales.filter(
  (l) => l !== routing.defaultLocale,
);

function splitLocale(pathname: string): { locale: string; rest: string } {
  const segments = pathname.split('/');
  const first = segments[1];
  if (first && PREFIXED_LOCALES.includes(first)) {
    const rest = '/' + segments.slice(2).join('/');
    return { locale: first, rest: rest === '/' ? '/' : rest };
  }
  return { locale: routing.defaultLocale, rest: pathname };
}

function withLocale(locale: string, path: string): string {
  if (locale === routing.defaultLocale) return path;
  return `/${locale}${path === '/' ? '' : path}`;
}

// Per-request CSP nonce. Edge runtime has Web Crypto only — no Node `crypto`.
// 128 bits of randomness encoded as base64; consumed by app/layout.tsx via
// `headers().get('x-nonce')` to nonce the theme-hydration <script>.
function generateNonce(): string {
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  // btoa on a binary string is the canonical Edge-safe base64 path.
  let bin = '';
  for (const byte of buf) bin += String.fromCharCode(byte);
  return btoa(bin);
}

// Derive Sentry's CSP violation-report endpoint from the DSN. Format:
//   https://<region>.ingest.sentry.io/api/<project-id>/security/?sentry_key=<key>
// Returns undefined when NEXT_PUBLIC_SENTRY_DSN is unset (report-uri omitted).
function sentryReportUri(dsn: string | undefined): string | undefined {
  if (!dsn) return undefined;
  try {
    const url = new URL(dsn);
    const key = url.username;
    const projectId = url.pathname.replace(/^\//, '');
    return `${url.protocol}//${url.host}/api/${projectId}/security/?sentry_key=${key}`;
  } catch {
    return undefined;
  }
}

function buildCsp(nonce: string): string {
  // Notes:
  //  - `'strict-dynamic'` lets the nonce'd inline script load further scripts
  //    by trust propagation; we don't actually load any, but it's the
  //    recommended posture from Google CSP-Evaluator for Next.js.
  //  - `'unsafe-inline'` in script-src is IGNORED by browsers that honor a
  //    nonce; we keep it as a fallback for older browsers that ignore the nonce.
  //  - `'unsafe-eval'` is added in development ONLY, because Next.js's React
  //    Fast Refresh runtime uses eval() for HMR. Without it, main-app.js
  //    fails to initialize and every client handler on every page is dead
  //    (buttons don't respond, forms fall back to native submit). Production
  //    builds don't use eval, so the header is automatically tight in prod.
  //  - styled-jsx / next/css injects inline <style>s — we have to allow
  //    `'unsafe-inline'` for styles. There is no nonce flow for styles in Next 14.
  //  - `connect-src` allows the Supabase project (REST/Auth/Realtime). The
  //    wildcard is scoped to *.supabase.co; the project URL is anon-key gated.
  const reportUri = sentryReportUri(process.env.NEXT_PUBLIC_SENTRY_DSN);
  const isDev = process.env.NODE_ENV !== 'production';
  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
  ].join(' ');
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // Sentry ingest — browser posts errors + traces to *.ingest.de.sentry.io
    // (DE region). Switch/add regions here if the DSN changes.
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.ingest.de.sentry.io",
    "frame-ancestors 'self'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    'upgrade-insecure-requests',
    // CSP violation reports → Sentry when a DSN is configured; otherwise
    // omitted so the header stays valid.
    ...(reportUri ? [`report-uri ${reportUri}`] : []),
  ].filter(Boolean).join('; ');
}

function isProtected(pathname: string): boolean {
  const { rest } = splitLocale(pathname);
  return PROTECTED_PREFIXES.some((p) => rest === p || rest.startsWith(`${p}/`));
}

// In-memory profile cache keyed by uid. Same 30s TTL / 256-entry soft cap as
// before — the suspended check runs on every request and this bounds the DB
// round-trip to once per user per 30s. Extended in 0041 to also carry the
// onboarding-completion marker so the two gates (suspend, onboarding) share a
// single profile read per request cycle instead of racing.
const STATUS_TTL_MS = 30_000;
interface ProfileCacheEntry {
  status: string;
  onboardingCompleted: boolean;
  expiresAt: number;
}
const profileCache = new Map<string, ProfileCacheEntry>();

function readCachedProfile(uid: string): ProfileCacheEntry | undefined {
  const entry = profileCache.get(uid);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    profileCache.delete(uid);
    return undefined;
  }
  return entry;
}

function writeCachedProfile(uid: string, status: string, onboardingCompleted: boolean) {
  profileCache.set(uid, {
    status,
    onboardingCompleted,
    expiresAt: Date.now() + STATUS_TTL_MS,
  });
  if (profileCache.size > 256) {
    const oldest = profileCache.keys().next().value;
    if (oldest) profileCache.delete(oldest);
  }
}

// The onboarding-completion gate: which protected routes should trigger a
// redirect to /onboarding for a signed-in user whose profile row still has
// onboarding_completed_at IS NULL. We exclude /onboarding itself (obvious)
// and /settings (so the user can, if they need to, sign out from there
// without being kicked back into the flow).
function requiresOnboarding(pathname: string): boolean {
  const { rest } = splitLocale(pathname);
  if (rest === '/onboarding' || rest.startsWith('/onboarding/')) return false;
  if (rest === '/settings' || rest.startsWith('/settings/')) return false;
  return isProtected(pathname);
}

export async function updateSession(request: NextRequest) {
  // CSP nonce flows: middleware mints → request headers → { Next reads the
  // request `Content-Security-Policy` to nonce its own bootstrap <script>s;
  // server components read `x-nonce` to nonce their inline <script>s } →
  // browser enforces the response `Content-Security-Policy`. Cloning request
  // headers is the only way to add a header downstream render code can read.
  //
  // The request CSP header is load-bearing, not cosmetic: `buildCsp` uses
  // `'strict-dynamic'`, which makes CSP3 browsers ignore `'self'`/`'unsafe-inline'`
  // in script-src, so an un-nonced framework script would be blocked. Next only
  // nonces those scripts when it finds the nonce in the request CSP header.
  const nonce = generateNonce();
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  let supabaseResponse = NextResponse.next({
    request: { headers: requestHeaders },
  });
  // Browser enforcement (the request header above only drives Next's noncing).
  supabaseResponse.headers.set('Content-Security-Policy', csp);

  // L7 — cookie attrs we want enforced regardless of upstream defaults.
  // Loose type because Supabase's SerializeOptions widens sameSite to include
  // booleans — we just spread upstream on top of our locked-in defaults.
  const isProd = process.env.NODE_ENV === 'production';
  type LooseCookieAttrs = Record<string, unknown>;
  const lockCookieOpts = (opts: LooseCookieAttrs | undefined) => ({
    sameSite: 'lax' as const,
    httpOnly: true,
    secure: isProd,
    path: '/',
    ...(opts ?? {}),
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({
            request: { headers: requestHeaders },
          });
          supabaseResponse.headers.set('Content-Security-Policy', csp);
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, lockCookieOpts(options)),
          );
        },
      },
    },
  );

  // IMPORTANT: getUser() must be called here to refresh the auth token.
  // Do NOT remove or run code between createServerClient and getUser —
  // it'll cause hard-to-debug session loss.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Email-confirmation gate (defense-in-depth). authRepo.currentUser() also
  // enforces this, but the middleware is the only layer that runs on every
  // request regardless of client code paths — so an unconfirmed session that
  // somehow reaches the app (auto-confirm disabled at project level, stale
  // cookie from a partially-migrated user, etc.) is severed here before it
  // can touch a protected route.
  if (user && !user.email_confirmed_at) {
    await supabase.auth.signOut();
    profileCache.delete(user.id);
    const { locale } = splitLocale(request.nextUrl.pathname);
    const url = request.nextUrl.clone();
    url.pathname = withLocale(locale, '/login');
    url.search = '?unconfirmed=1';
    const redirect = NextResponse.redirect(url);
    redirect.headers.set('Content-Security-Policy', csp);
    supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }

  // Suspended check + onboarding gate share a single profile read per user
  // per 30s. signOut() writes cookie expiries onto supabaseResponse via
  // setAll(); we then copy them onto the redirect so the browser drops the
  // auth cookies on the same hop.
  if (user) {
    let cached = readCachedProfile(user.id);
    // We only cache the "onboarding completed" state — never the "pending"
    // state. A pending user re-reads on every request so the redirect stops
    // instantly the moment the setup submit lands, instead of waiting up to
    // STATUS_TTL_MS for a stale cached `false` to expire. Completed users
    // (the common path) get the full 30s cache.
    if (cached === undefined || cached.onboardingCompleted === false) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('status,onboarding_completed_at')
        .eq('id', user.id)
        .maybeSingle();
      const row = profile as { status: string; onboarding_completed_at: string | null } | null;
      cached = {
        status: row?.status ?? 'active',
        onboardingCompleted: row?.onboarding_completed_at != null,
        expiresAt: Date.now() + STATUS_TTL_MS,
      };
      if (cached.onboardingCompleted) {
        writeCachedProfile(user.id, cached.status, cached.onboardingCompleted);
      }
    }
    if (cached.status === 'suspended') {
      await supabase.auth.signOut();
      profileCache.delete(user.id);
      const { locale } = splitLocale(request.nextUrl.pathname);
      const url = request.nextUrl.clone();
      url.pathname = withLocale(locale, '/login');
      url.search = '?suspended=1';
      const redirect = NextResponse.redirect(url);
      redirect.headers.set('Content-Security-Policy', csp);
      supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
      return redirect;
    }
    // Onboarding gate: an authenticated, active user who hasn't completed
    // setup can only reach /onboarding (or /settings, so they retain a sign-out
    // path). Any other protected route bounces here. Since the setup submit
    // clears profileCache implicitly on TTL expiry, the redirect will stop as
    // soon as the next 30s window opens; the userRepo.update() call in the
    // onboarding page also invalidates the cache entry via ?next below.
    if (!cached.onboardingCompleted && requiresOnboarding(request.nextUrl.pathname)) {
      const { locale, rest } = splitLocale(request.nextUrl.pathname);
      const url = request.nextUrl.clone();
      url.pathname = withLocale(locale, '/onboarding');
      url.search = `?next=${encodeURIComponent(rest + (request.nextUrl.search || ''))}`;
      const redirect = NextResponse.redirect(url);
      redirect.headers.set('Content-Security-Policy', csp);
      supabaseResponse.cookies.getAll().forEach((c) => redirect.cookies.set(c));
      return redirect;
    }
  }

  const { pathname, search } = request.nextUrl;
  if (!user && isProtected(pathname)) {
    const { locale } = splitLocale(pathname);
    const redirect = request.nextUrl.clone();
    redirect.pathname = withLocale(locale, '/login');
    redirect.search = `?next=${encodeURIComponent(pathname + search)}`;
    const res = NextResponse.redirect(redirect);
    res.headers.set('Content-Security-Policy', csp);
    return res;
  }

  return supabaseResponse;
}

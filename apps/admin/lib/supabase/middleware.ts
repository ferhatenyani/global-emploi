import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

// Per-request CSP nonce. Edge runtime exposes Web Crypto only (no Node
// `crypto`). 128 bits of randomness, base64-encoded. Next.js auto-applies this
// nonce to its own framework bootstrap/streaming <script>s when it finds it in
// the *request* `Content-Security-Policy` header (see app-render's
// getScriptNonceFromHeader) — which is why `buildCsp` output is set on the
// request headers below, not only on the response.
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
  const reportUri = sentryReportUri(process.env.NEXT_PUBLIC_SENTRY_DSN);
  // Turbopack / React Refresh in development uses `eval()` to reconstruct
  // cross-realm callstacks and swap modules; a strict script-src throws
  // `EvalError: eval is not supported`. Only enabled off-prod — a prod build
  // omits it entirely, keeping the released policy tight.
  const isDev = process.env.NODE_ENV !== 'production';
  const evalDirective = isDev ? " 'unsafe-eval'" : '';
  // Notes:
  //  - `'strict-dynamic'` lets the nonce'd bootstrap script pull in the rest of
  //    the app's chunks by trust propagation; it also makes CSP3 browsers
  //    ignore `'self'`/host-allowlists/`'unsafe-inline'` in script-src, so the
  //    nonce is the *only* thing that admits an inline script. That is exactly
  //    why the framework scripts must be nonced (they are, via the request CSP
  //    header above) — a static `script-src 'self'` blocks them outright.
  //  - `'unsafe-inline'` is kept purely as a fallback for pre-CSP3 browsers
  //    that ignore both the nonce and `'strict-dynamic'`; modern browsers drop
  //    it. It does not weaken the policy where it matters.
  //  - styled-jsx / next/css injects inline <style>s — Next 14 has no nonce
  //    flow for styles, so `'unsafe-inline'` in style-src is required.
  //  - The admin surface is never legitimately framed, so it stays stricter
  //    than the web app: `frame-ancestors 'none'` (paired with X-Frame-Options
  //    DENY in next.config.mjs).
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'unsafe-inline'${evalDirective}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    // Supabase REST/Auth/Realtime — https:// and wss://, scoped to the
    // project's *.supabase.co host (anon-key gated).
    // Sentry ingest — browser posts errors + traces to *.ingest.de.sentry.io
    // (DE region). Switch/add regions here if the DSN changes.
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.ingest.de.sentry.io",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    'upgrade-insecure-requests',
    // CSP violation reports → Sentry when a DSN is configured; otherwise
    // omitted so the header stays valid.
    ...(reportUri ? [`report-uri ${reportUri}`] : []),
  ].filter(Boolean).join('; ');
}

// In-memory cache of (role, status) per uid, scoped to this Node process.
// Default Edge/Node runtime keeps one module instance per server worker, so
// this absorbs ~30s of repeat hits from the same admin without a DB round-trip
// per nav. Tradeoff: a role demotion or status flip takes up to TTL_MS to
// lock the user out via this code path — the JWT TTL (default 1h) bounds the
// worst case, and set_user_status callers should pair the flip with an
// auth.admin.signOut() (Route Handler) when instant revoke matters.
const PROFILE_TTL_MS = 30_000;
type ProfileSnapshot = { role: string | null; status: string };
const profileCache = new Map<string, { snapshot: ProfileSnapshot; expiresAt: number }>();

function readCachedProfile(uid: string): ProfileSnapshot | undefined {
  const entry = profileCache.get(uid);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    profileCache.delete(uid);
    return undefined;
  }
  return entry.snapshot;
}

function writeCachedProfile(uid: string, snapshot: ProfileSnapshot) {
  profileCache.set(uid, { snapshot, expiresAt: Date.now() + PROFILE_TTL_MS });
  // Tiny LRU-ish cap to keep this from growing unbounded under a long-lived
  // server with many distinct admins. 256 entries × ~96B ≈ trivial.
  if (profileCache.size > 256) {
    const oldest = profileCache.keys().next().value;
    if (oldest) profileCache.delete(oldest);
  }
}

export interface UpdateSessionResult {
  response: NextResponse;
  user: { id: string; email?: string | null } | null;
  role: string | null;
  status: string;
  /** True iff the caller's session was killed because the user is suspended.
   *  When set, the middleware top-level should redirect to /login?suspended=1
   *  with the auth-cookie clear-headers from `response` already populated. */
  suspended: boolean;
  /** The per-request CSP for this response. The top-level middleware must copy
   *  it onto any redirect it returns in place of `response`, so redirects carry
   *  the same policy (and so Next can nonce their bootstrap scripts). */
  csp: string;
}

export async function updateSession(request: NextRequest): Promise<UpdateSessionResult> {
  // CSP nonce flow: mint here → set on the cloned *request* headers (Next reads
  // it to nonce its framework scripts) → set on the response (browser
  // enforcement). `x-nonce` is also forwarded for any server component that
  // wants to nonce an inline <script> of its own.
  const nonce = generateNonce();
  const csp = buildCsp(nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  let supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
  supabaseResponse.headers.set('Content-Security-Policy', csp);

  // L7 — explicit cookie attrs (Lax + httpOnly + Secure in prod), independent
  // of @supabase/ssr defaults. Belt-and-suspenders so a future SDK change
  // can't silently flip SameSite to None and open CSRF on every POST route.
  const isProd = process.env.NODE_ENV === 'production';
  // Loose type — Supabase's SerializeOptions widens sameSite to include
  // booleans, so we accept that shape and just spread the upstream options
  // on top of our locked-in defaults.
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
          supabaseResponse = NextResponse.next({ request: { headers: requestHeaders } });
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
  const { data } = await supabase.auth.getUser();

  let role: string | null = null;
  let status = 'active';
  let suspended = false;

  if (data.user) {
    const cached = readCachedProfile(data.user.id);
    if (cached !== undefined) {
      role = cached.role;
      status = cached.status;
    } else {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role,status')
        .eq('id', data.user.id)
        .maybeSingle();
      const row = (profile as { role: string; status: string } | null) ?? null;
      role = row?.role ?? null;
      status = row?.status ?? 'active';
      writeCachedProfile(data.user.id, { role, status });
    }

    if (status === 'suspended') {
      // Kill the session so the user can't keep navigating with a stale cookie.
      // signOut() writes Set-Cookie expiries onto supabaseResponse via setAll().
      await supabase.auth.signOut();
      // Drop the cached snapshot too — next request gets a fresh read (anon).
      profileCache.delete(data.user.id);
      suspended = true;
    }
  }

  return { response: supabaseResponse, user: data.user, role, status, suspended, csp };
}

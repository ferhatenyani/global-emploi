import { withSentryConfig } from '@sentry/nextjs';
import createNextIntlPlugin from 'next-intl/plugin';

// Points next-intl at the server-side request config (locale + messages loader).
// Must match the file we created at apps/web/i18n/request.ts.
const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

// Response-wide security headers applied on every route. CSP is NOT set here
// because it needs a per-request nonce — see apps/web/lib/supabase/middleware.ts
// (`buildCspHeader`) and the `<script nonce={...}>` consumer in app/layout.tsx.
const securityHeaders = [
  // HSTS preload-eligible. 1y max-age, includes subdomains. Browsers cache this
  // across navigations; only enable behind a domain you're sure stays HTTPS-only.
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
  // Disallow MIME-sniffing — a JSON response can never be rendered as HTML.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Defense-in-depth alongside CSP frame-ancestors (set in middleware).
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  // Don't leak full paths (incl. `?next=…`, `?code=…`) across origins.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Disable every powerful feature by default; opt-in per route if ever needed.
  {
    key: 'Permissions-Policy',
    value:
      'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()',
  },
  // Don't leak DNS lookups for links the user hasn't chosen to follow.
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@jobmarket/ui', '@jobmarket/mock', '@jobmarket/types'],
  typedRoutes: false,
  agentRules: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

// Sentry wrapper. Source-map upload activates only when SENTRY_AUTH_TOKEN is set
// (typically only in CI); otherwise this is a pass-through that still ships the
// SDK. Add `org` + `SENTRY_AUTH_TOKEN` to the CI env to enable symbolication.
export default withSentryConfig(withNextIntl(nextConfig), {
  project: 'globalemploi-web',
  silent: !process.env.CI,
  widenClientFileUpload: true,
  hideSourceMaps: true,
  disableLogger: true,
});

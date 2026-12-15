// Response-wide security headers. CSP is NOT set here: it needs a per-request
// nonce so Next.js can nonce its own inline bootstrap/streaming scripts (a
// static `script-src 'self'` blocks them and the app never hydrates). The CSP
// lives in middleware — see apps/admin/lib/supabase/middleware.ts (`buildCsp`).
const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // The admin surface is never legitimately framed — block it entirely.
  // Defense-in-depth alongside the CSP `frame-ancestors 'none'` set in middleware.
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value:
      'accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), interest-cohort=()',
  },
  // Don't leak DNS lookups for links the user hasn't chosen to follow.
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

import { withSentryConfig } from '@sentry/nextjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@jobmarket/ui', '@jobmarket/mock', '@jobmarket/types'],
  agentRules: false,
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

// Sentry wrapper. Source-map upload activates only when SENTRY_AUTH_TOKEN is set
// (typically only in CI); otherwise this is a pass-through that still ships the
// SDK. Add `org` + `SENTRY_AUTH_TOKEN` to the CI env to enable symbolication.
export default withSentryConfig(nextConfig, {
  project: 'globalemploi-admin',
  silent: !process.env.CI,
  widenClientFileUpload: true,
  hideSourceMaps: true,
  disableLogger: true,
});

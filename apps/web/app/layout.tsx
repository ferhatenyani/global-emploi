// Thin root layout: the real <html>/<body> element lives in
// app/[locale]/layout.tsx so we can set `lang` and `dir` per request based on
// the resolved locale. Next.js accepts this because every user-facing page
// routes through [locale], which supplies the required root tags. API routes
// (/api/*) and the auth callback (/auth/callback) don't render HTML, so they
// don't need a root layout with markup.
//
// force-dynamic is inherited by nested layouts but stated explicitly here so
// a refactor that moves the headers() call out of [locale]/layout doesn't
// silently flip the route to static — which would break the CSP nonce flow
// (see the long comment in [locale]/layout.tsx).
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return children;
}

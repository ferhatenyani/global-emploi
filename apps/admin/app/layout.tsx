import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { ToastProvider } from '@jobmarket/ui';
import './globals.css';

// Self-hosted via next/font so `font-src 'self'` in CSP covers it without a
// rule change. Admin has no landing display face — just Inter for UI.
const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: {
    default: 'GlobalEmploi Admin — Tableau de bord',
    template: '%s · GlobalEmploi Admin',
  },
  description: 'Back-office GlobalEmploi : pilotage des utilisateurs, sources, notifications et journal d\'activité.',
};

// CSP nonces require per-request rendering: the middleware mints a nonce and
// puts it on the request `Content-Security-Policy` header, and Next.js can only
// stamp that nonce onto its inline bootstrap <script>s while dynamically
// rendering the response. Statically prerendered pages are baked at build time
// with no nonce, so a strict `script-src 'nonce-…' 'strict-dynamic'` policy
// blocks them and the app never hydrates. Force dynamic so every route picks up
// the per-request nonce. (An authed back-office has nothing to gain from static
// prerender anyway — every page is session-gated and reads live data.)
export const dynamic = 'force-dynamic';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAFAFC' },
    { media: '(prefers-color-scheme: dark)', color: '#0A0A0B' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" suppressHydrationWarning className={inter.variable}>
      {/* suppressHydrationWarning on <body>: browser extensions (ColorZilla adds
          `cz-shortcut-listen`, Grammarly adds its own attrs, etc.) mutate <body>
          before React hydrates, producing an attribute mismatch we can't fix
          from userland. */}
      <body className="min-h-dvh bg-bg text-text antialiased" suppressHydrationWarning>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

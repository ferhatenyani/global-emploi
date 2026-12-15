import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { Inter, Bricolage_Grotesque } from 'next/font/google';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { getMessages, getTranslations, setRequestLocale } from 'next-intl/server';
import { ToastProvider } from '@jobmarket/ui';
import '../globals.css';
import { ThemeProvider } from './_components/theme-provider';
import { SmoothScrollProvider } from './_components/smooth-scroll-provider';
import { routing, type Locale } from '@/i18n/routing';

// Self-hosted via next/font: files land under /_next/static/media so
// `font-src 'self'` in the middleware CSP covers them without a rule change.
// Inter is the product body/UI face; Bricolage Grotesque is the landing
// display face, exposed as CSS variables so packages/ui typography tokens can
// consume them. Inter does not ship an Arabic subset — Arabic glyphs fall back
// through the system font stack in globals.css (Noto Sans Arabic on modern OSs).
const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-sans',
  display: 'swap',
});

const bricolage = Bricolage_Grotesque({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-display',
  display: 'swap',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#FAFAFC' },
    { media: '(prefers-color-scheme: dark)', color: '#0A0A0B' },
  ],
};

// CSP nonce path is load-bearing security here (see middleware.ts + SECURITY.md
// session log 2026-07-10). Nonces are minted per request in middleware — if
// this layout ever renders STATICALLY (build-time HTML), the per-request nonce
// never reaches the emitted <script> tag, `strict-dynamic` in CSP blocks every
// un-nonced framework script, and the app fails to hydrate.
//
// Today this layout is dynamic implicitly because it calls `headers()`. A
// future refactor that removes that call would silently flip the route to
// static export. `force-dynamic` makes the requirement explicit AND belt-and-
// suspenders — mirrors apps/admin/app/layout.tsx, which had exactly this bug.
// Do NOT remove.
export const dynamic = 'force-dynamic';

// Pre-generate the three locale variants at build time so cold requests don't
// pay the locale-detection cost. Runtime routing still handles cookie-driven
// re-routes.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: 'common.meta' });
  return {
    title: {
      default: t('titleDefault'),
      template: t('titleTemplate'),
    },
    description: t('description'),
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }
  // Enables static rendering for this segment when possible while still
  // reading the request-scoped locale from below.
  setRequestLocale(locale);
  const messages = await getMessages();
  const tActions = await getTranslations({ locale, namespace: 'common.actions' });

  // The middleware (apps/web/lib/supabase/middleware.ts) mints a per-request
  // CSP nonce and forwards it on the `x-nonce` request header so the inline
  // theme-hydration <script> below can be allow-listed by CSP. Missing nonce
  // (e.g. a request that somehow skipped middleware) collapses CSP for the
  // script — preferable to crashing the page.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const dir = locale === 'ar' ? 'rtl' : 'ltr';

  return (
    <html
      lang={locale}
      dir={dir}
      suppressHydrationWarning
      className={`${inter.variable} ${bricolage.variable}`}
    >
      <head>
        {/* Anti-flash theme hydration. Served as a static asset (not inline)
            so React 19 hoists it as a Resource — inline <script> nodes trip
            "Encountered a script tag while rendering React component" on
            every locale-switch RSC reconciliation, and neither
            suppressHydrationWarning nor memo silence that warning. `async` is
            required for React 19 to recognize it as hoistable; the preload
            hint keeps FOUC risk negligible for a ~200B same-origin file.
            Nonce is mandatory: our CSP uses `strict-dynamic`, so external
            scripts only execute when nonce'd. Contents live in
            apps/web/public/theme-hydration.js. */}
        <link rel="preload" href="/theme-hydration.js" as="script" nonce={nonce} />
        <script async src="/theme-hydration.js" nonce={nonce} />
      </head>
      {/* suppressHydrationWarning on <body>: browser extensions (ColorZilla's
          `cz-shortcut-listen`, Grammarly's data-* attrs, etc.) mutate body
          attributes before React hydrates, causing an unrecoverable mismatch. */}
      <body className="min-h-dvh bg-bg text-text antialiased" suppressHydrationWarning>
        <NextIntlClientProvider messages={messages} locale={locale as Locale}>
          <ThemeProvider>
            <SmoothScrollProvider />
            <ToastProvider closeLabel={tActions('closeNotification')}>{children}</ToastProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

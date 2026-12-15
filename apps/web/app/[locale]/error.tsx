'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { AlertTriangle, Home, RefreshCcw } from 'lucide-react';
import { Button } from '@jobmarket/ui';
import { Link } from '@/i18n/navigation';

/**
 * Global error boundary. Next.js calls this whenever a render throws above the
 * route segment boundary — including hydration mismatches in development.
 *
 * The visual stays calm: an Apple-style symbol, a one-line apology, and the
 * one action that actually helps (retry). We mirror not-found.tsx's quiet
 * background so a runtime error doesn't suddenly redesign the page.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('marketing.error');

  // Surface to the console in dev so the actual stack still hits the terminal.
  // In production this is a no-op for the user but useful for any wired-up
  // error reporters that hook the console.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.error('[app/error] runtime error:', error);
    }
  }, [error]);

  const showDigest = process.env.NODE_ENV !== 'production' && Boolean(error?.digest || error?.message);

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-bg px-5 py-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_45%_at_50%_30%,rgba(255,59,48,0.08),transparent_70%)] dark:bg-[radial-gradient(60%_45%_at_50%_30%,rgba(255,69,58,0.18),transparent_70%)]"
      />

      <div className="flex w-full max-w-md flex-col items-center text-center">
        <span
          aria-hidden="true"
          className="inline-flex h-14 w-14 items-center justify-center rounded-full border border-error-100 bg-error-50 text-error-600 shadow-xs dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          <AlertTriangle className="h-7 w-7" strokeWidth={1.75} />
        </span>

        <h1 className="mt-6 text-balance text-2xl font-semibold tracking-tight text-text sm:text-[28px]">
          {t('title')}
        </h1>
        <p className="mt-2 max-w-sm text-pretty text-sm text-text-secondary sm:text-base">
          {t('description')}
        </p>

        <div className="mt-7 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-center sm:gap-3">
          <Button
            variant="primary"
            size="md"
            block
            onClick={() => reset()}
            leftIcon={<RefreshCcw aria-hidden="true" className="h-4 w-4" />}
            className="sm:w-auto"
          >
            {t('retry')}
          </Button>
          <Link href="/" className="inline-flex">
            <Button
              variant="secondary"
              size="md"
              block
              leftIcon={<Home aria-hidden="true" className="h-4 w-4" />}
              className="sm:w-auto"
            >
              {t('backHome')}
            </Button>
          </Link>
        </div>

        {showDigest ? (
          <details className="mt-8 w-full max-w-sm rounded-lg border border-border/60 bg-surface px-3 py-2 text-start text-xs text-text-tertiary [&_summary]:cursor-pointer">
            <summary className="select-none font-medium text-text-secondary">
              {t('technicalDetails')}
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">
              {error?.digest ? `digest: ${error.digest}\n` : ''}
              {error?.message ?? t('unknownError')}
            </pre>
          </details>
        ) : null}
      </div>
    </main>
  );
}

'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, Home, RefreshCcw } from 'lucide-react';
import { Button } from '@jobmarket/ui';

export default function AdminRootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.error('[admin/error] runtime error:', error);
    }
  }, [error]);

  const showDetails =
    process.env.NODE_ENV !== 'production' && Boolean(error?.digest || error?.message);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-16 text-text">
      <div className="flex w-full max-w-md flex-col items-start text-left">
        <span
          aria-hidden="true"
          className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-error-100 bg-error-50 text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
        </span>

        <h1 className="mt-5 text-xl font-semibold tracking-tight text-text sm:text-2xl">
          Une erreur est survenue
        </h1>
        <p className="mt-1.5 max-w-sm text-sm text-text-secondary">
          Le back-office n&apos;a pas pu afficher cette section. Vous pouvez réessayer ou
          revenir au tableau de bord.
        </p>

        <div className="mt-6 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
          <Button
            variant="primary"
            size="md"
            block
            onClick={() => reset()}
            leftIcon={<RefreshCcw aria-hidden="true" className="h-4 w-4" />}
            className="sm:w-auto"
          >
            Réessayer
          </Button>
          <Link href="/" className="inline-flex">
            <Button
              variant="secondary"
              size="md"
              block
              leftIcon={<Home aria-hidden="true" className="h-4 w-4" />}
              className="sm:w-auto"
            >
              Tableau de bord
            </Button>
          </Link>
        </div>

        {showDetails ? (
          <details className="mt-8 w-full rounded-lg border border-border/60 bg-surface px-3 py-2 text-xs text-text-tertiary [&_summary]:cursor-pointer">
            <summary className="select-none font-medium text-text-secondary">
              Détails techniques
            </summary>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">
              {error?.digest ? `digest: ${error.digest}\n` : ''}
              {error?.message ?? 'Erreur inconnue'}
            </pre>
          </details>
        ) : null}
      </div>
    </main>
  );
}

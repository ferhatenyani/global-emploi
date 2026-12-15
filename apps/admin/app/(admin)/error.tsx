'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowLeft, RefreshCcw } from 'lucide-react';
import { Button, Card, CardBody } from '@jobmarket/ui';

export default function AdminSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      // eslint-disable-next-line no-console
      console.error('[(admin)/error] runtime error:', error);
    }
  }, [error]);

  const showDetails =
    process.env.NODE_ENV !== 'production' && Boolean(error?.digest || error?.message);

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
      <Card variant="elevated" padding="lg" className="relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-error-500/60 to-transparent"
        />
        <CardBody className="flex flex-col items-start gap-4 text-text">
          <span
            aria-hidden="true"
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-error-100 bg-error-50 text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
          >
            <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
          </span>

          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">
              Cette section n&apos;a pas pu être chargée
            </h1>
            <p className="max-w-md text-sm text-text-secondary">
              Une erreur s&apos;est produite en affichant ce module du back-office.
              Réessayez, ou revenez au tableau de bord.
            </p>
          </div>

          <div className="mt-1 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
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
                leftIcon={<ArrowLeft aria-hidden="true" className="h-4 w-4" />}
                className="sm:w-auto"
              >
                Tableau de bord
              </Button>
            </Link>
          </div>

          {showDetails ? (
            <details className="mt-2 w-full rounded-lg border border-border/60 bg-surface-muted/60 px-3 py-2 text-xs text-text-tertiary [&_summary]:cursor-pointer">
              <summary className="select-none font-medium text-text-secondary">
                Détails techniques
              </summary>
              <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">
                {error?.digest ? `digest: ${error.digest}\n` : ''}
                {error?.message ?? 'Erreur inconnue'}
              </pre>
            </details>
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}

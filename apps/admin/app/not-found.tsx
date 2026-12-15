import Link from 'next/link';
import { ArrowLeft, Home } from 'lucide-react';
import { Button } from '@jobmarket/ui';

export const metadata = {
  title: 'Page introuvable',
  description: 'La page demandée n\'existe pas dans le back-office.',
};

export default function AdminNotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-bg px-5 py-16 text-text">
      <div className="flex w-full max-w-md flex-col items-start text-left">
        <span className="inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.08em] text-text-tertiary">
          Erreur 404
        </span>

        <h1
          className="mt-5 select-none font-semibold tabular-nums text-text"
          style={{
            fontSize: 'clamp(72px, 16vw, 128px)',
            letterSpacing: '-0.06em',
            lineHeight: 0.95,
          }}
        >
          404
        </h1>

        <h2 className="mt-4 text-xl font-semibold tracking-tight text-text sm:text-2xl">
          Page introuvable
        </h2>
        <p className="mt-1.5 max-w-sm text-sm text-text-secondary">
          Cette page n&apos;existe pas ou a été déplacée. Vérifiez l&apos;URL ou retournez
          au tableau de bord.
        </p>

        <div className="mt-6 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
          <Link href="/" className="inline-flex">
            <Button
              variant="primary"
              size="md"
              block
              leftIcon={<Home aria-hidden="true" className="h-4 w-4" />}
              className="sm:w-auto"
            >
              Tableau de bord
            </Button>
          </Link>
          <Link href="/jobs" className="inline-flex">
            <Button
              variant="secondary"
              size="md"
              block
              leftIcon={<ArrowLeft aria-hidden="true" className="h-4 w-4" />}
              className="sm:w-auto"
            >
              Voir les offres
            </Button>
          </Link>
        </div>
      </div>
    </main>
  );
}

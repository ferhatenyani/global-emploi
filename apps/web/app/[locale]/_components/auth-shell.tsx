'use client';

import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@jobmarket/ui';
import { Link } from '@/i18n/navigation';
import { Logo } from './logo';

/**
 * Shared chrome for the four auth screens. Provides:
 *  - a subtle two-stop radial backdrop (Apple-style),
 *  - a centered card on a calm surface,
 *  - a top "back to home" link + brand,
 *  - a footer with the legal/help links the cahier demands.
 *
 * The page contents themselves go inside `children`; the heading + sub-copy
 * are passed in as props so each screen stays declarative.
 *
 * Client component: all auth pages that consume this shell are `'use client'`
 * (they own form state + toasts), so a client shell keeps rendering simple
 * and lets us use `useTranslations` synchronously.
 */
export interface AuthShellProps {
  heading: ReactNode;
  subheading?: ReactNode;
  children: ReactNode;
  /** Slot under the form, typically the "no account / has account" line. */
  footer?: ReactNode;
  className?: string;
}

export function AuthShell({ heading, subheading, children, footer, className }: AuthShellProps) {
  const t = useTranslations('auth.shell');
  return (
    <div className="relative min-h-dvh bg-bg">
      {/* Ambient backdrop — two very soft tints, almost imperceptible. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          background:
            'radial-gradient(60% 50% at 15% 0%, rgba(0,122,255,0.10), transparent 70%), radial-gradient(50% 40% at 100% 100%, rgba(90,200,250,0.08), transparent 70%)',
        }}
      />

      <header className="relative">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label={t('backHomeAria')}
            className="inline-flex shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
          >
            <Logo />
          </Link>
          <Link
            href="/"
            className="hidden h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 sm:inline-flex"
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
            {t('backHome')}
          </Link>
        </div>
      </header>

      <main className="relative mx-auto flex w-full max-w-md flex-col px-4 pb-12 pt-6 sm:max-w-md sm:px-6 sm:pb-16 sm:pt-10">
        <div className={cn('flex flex-col', className)}>
          <div className="text-center sm:text-start">
            <h1 className="text-balance text-3xl font-semibold tracking-tight text-text sm:text-[32px] sm:leading-tight">
              {heading}
            </h1>
            {subheading ? (
              <p className="mt-2 text-pretty text-sm leading-relaxed text-text-secondary sm:text-base">
                {subheading}
              </p>
            ) : null}
          </div>

          <div
            className={cn(
              'mt-7 rounded-2xl border border-border bg-surface/95 p-6 shadow-sm sm:mt-8 sm:p-8',
              'backdrop-blur supports-[backdrop-filter]:bg-surface/90',
            )}
          >
            {children}
          </div>

          {footer ? (
            <p className="mt-6 text-center text-sm text-text-secondary">{footer}</p>
          ) : null}
        </div>

        <p className="mt-10 text-center text-xs text-text-tertiary">
          {t.rich('legal', {
            cgu: (chunks) => (
              <Link
                href="/a-propos?tab=cgu"
                className="text-text-secondary underline-offset-4 hover:underline"
              >
                {chunks}
              </Link>
            ),
            privacy: (chunks) => (
              <Link
                href="/a-propos?tab=confidentialite"
                className="text-text-secondary underline-offset-4 hover:underline"
              >
                {chunks}
              </Link>
            ),
          })}
        </p>
      </main>
    </div>
  );
}

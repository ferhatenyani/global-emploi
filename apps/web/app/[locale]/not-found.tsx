import { getTranslations } from 'next-intl/server';
import { ArrowRight, Briefcase, Home } from 'lucide-react';
import { Button } from '@jobmarket/ui';
import { Link } from '@/i18n/navigation';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'marketing.notFound' });
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
  };
}

/**
 * Global 404. We deliberately avoid the giant-billboard "404" treatment that
 * feels like an enterprise dashboard — the goal is the restrained Apple feel:
 * a quiet number in display weight, tight kerning, then the actual recovery
 * actions sitting right where the eye lands.
 *
 * No Card border around the content; the floating composition reads more like
 * a system page than a modal, which is the mood we want for a dead-end URL.
 */
export default async function NotFound() {
  const t = await getTranslations('marketing.notFound');
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-bg px-5 py-16">
      {/* Soft radial wash — close to the brand color but at very low opacity so
          it never competes with the foreground text. Cuts visual flatness
          without earning the page a "design" feel. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_45%_at_50%_30%,rgba(0,122,255,0.10),transparent_70%)] dark:bg-[radial-gradient(60%_45%_at_50%_30%,rgba(10,132,255,0.18),transparent_70%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.4] mix-blend-multiply [background-image:radial-gradient(rgb(var(--color-border-strong))_0.6px,transparent_0.6px)] [background-size:22px_22px] dark:mix-blend-screen dark:opacity-[0.15]"
      />

      <div className="flex w-full max-w-md flex-col items-center text-center">
        <span
          aria-hidden="true"
          className="inline-flex items-center rounded-full border border-border bg-surface/80 px-2.5 py-1 text-[11px] font-medium uppercase tracking-[0.08em] text-text-tertiary shadow-xs backdrop-blur"
        >
          {t('badge')}
        </span>

        <h1
          className="mt-6 select-none font-semibold tabular-nums text-text"
          style={{
            // Slightly negative tracking + heavy weight gets close to SF Pro
            // Display in big sizes without shipping the font itself.
            fontSize: 'clamp(96px, 22vw, 168px)',
            letterSpacing: '-0.06em',
            lineHeight: 0.95,
          }}
        >
          404
        </h1>

        <h2 className="mt-5 text-balance text-2xl font-semibold tracking-tight text-text sm:text-[28px]">
          {t('heading')}
        </h2>
        <p className="mt-2 max-w-sm text-pretty text-sm text-text-secondary sm:text-base">
          {t('description')}
        </p>

        <div className="mt-7 flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:justify-center sm:gap-3">
          <Link href="/" className="inline-flex">
            <Button
              variant="primary"
              size="md"
              block
              leftIcon={<Home aria-hidden="true" className="h-4 w-4" />}
              className="sm:w-auto"
            >
              {t('backHome')}
            </Button>
          </Link>
          <Link href="/jobs" className="inline-flex">
            <Button
              variant="secondary"
              size="md"
              block
              leftIcon={<Briefcase aria-hidden="true" className="h-4 w-4" />}
              rightIcon={<ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />}
              className="sm:w-auto"
            >
              {t('viewJobs')}
            </Button>
          </Link>
        </div>

        <p className="mt-10 text-xs text-text-tertiary">
          <a
            href="mailto:support@jobmarket.fr?subject=Page%20introuvable"
            className="underline-offset-4 transition-colors duration-fast hover:text-text-secondary hover:underline"
          >
            {t('reportProblem')}
          </a>
        </p>
      </div>
    </main>
  );
}

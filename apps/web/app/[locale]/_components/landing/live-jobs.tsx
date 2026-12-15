import { getTranslations } from 'next-intl/server';
import { JobsTicker } from './jobs-ticker';
import { RevealSection, RevealItem } from './reveal';

/*
 * LiveJobsScene — quiet header + auto-scrolling ticker.
 *
 * No counter chip, no source pill, no auto-défilement indicator. The section
 * is just its title + the moving ticker itself. Vercel-like restraint.
 */

// Kept re-exported for backwards compatibility with earlier page.tsx imports.
export type LiveJob = {
  id: string;
  title: string;
  company: string;
  url: string;
  location: string;
  category: string | null;
  postedAt: string;
  source: 'Remotive';
};

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export async function LiveJobsScene(_props: { totalCount?: number } = {}) {
  const t = await getTranslations('marketing.landing.liveJobs');
  return (
    // On desktop (lg+) the section becomes a 5/7 split: the header column
    // holds the eyebrow / heading / supporting caption, the ticker column
    // takes the majority of the width. Below lg it collapses back to the
    // single-column stack the mobile/tablet layouts already ship.
    <RevealSection id="en-direct" className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 sm:py-18 lg:max-w-[1360px] lg:px-8 lg:py-24">
      <div className="lg:grid lg:grid-cols-12 lg:gap-16 xl:gap-20">
        <RevealItem delay={0} className="mb-8 max-w-2xl sm:mb-10 lg:col-span-5 lg:mb-0 lg:self-start lg:pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-tertiary">
          {t('eyebrow')}
        </p>
        {/*
          Mobile heading floor bumped from 1.5rem (24px) → 1.75rem (28px).
          24px reads timid on a portrait screen where the heading is the anchor
          of the section; 28px + tight -0.03em tracking + 1.05 line-height gives
          the same "display" presence the desktop 40px has. Desktop cap now
          scales further (up to 3.25rem / 52px) so the heading column has real
          weight against the wide ticker on 1440px+ screens.
        */}
        <h2
          className="mt-1.5 font-display font-semibold text-text sm:mt-2"
          style={{
            fontSize: 'clamp(1.75rem, 3.2vw, 3.25rem)',
            lineHeight: 1.05,
            letterSpacing: '-0.03em',
            textWrap: 'balance',
          }}
        >
          {t('heading')}
        </h2>
        {/* Desktop-only supporting caption — the ticker itself IS the content
            on mobile, so a caption would just push it further down the fold.
            On desktop the split column needs something below the heading or
            the space reads as accidental. */}
        <p
          className="mt-4 hidden max-w-[42ch] text-text-secondary lg:block"
          style={{
            fontSize: 'clamp(0.9375rem, 0.9rem + 0.2vw, 1.0625rem)',
            lineHeight: 1.55,
            textWrap: 'pretty',
          }}
        >
          {t('supporting')}
        </p>
        </RevealItem>

        <RevealItem delay={0.14} className="lg:col-span-7">
          <JobsTicker />
        </RevealItem>
      </div>
    </RevealSection>
  );
}

export async function LiveJobsSkeleton() {
  const t = await getTranslations('marketing.landing.liveJobs');
  return (
    <section className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 sm:py-18 lg:max-w-[1360px] lg:px-8 lg:py-24" aria-hidden="true">
      <div className="lg:grid lg:grid-cols-12 lg:gap-16 xl:gap-20">
        <div className="mb-8 max-w-2xl sm:mb-10 lg:col-span-5 lg:mb-0 lg:pt-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-tertiary">
            {t('eyebrow')}
          </p>
          <h2
            className="mt-1.5 font-display font-semibold text-text sm:mt-2"
            style={{
              fontSize: 'clamp(1.75rem, 3.2vw, 3.25rem)',
              lineHeight: 1.05,
              letterSpacing: '-0.03em',
              textWrap: 'balance',
            }}
          >
            {t('heading')}
          </h2>
        </div>
        <div className="flex flex-col gap-3 lg:col-span-7">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[76px] rounded-2xl bg-surface-muted" />
          ))}
        </div>
      </div>
    </section>
  );
}

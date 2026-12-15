'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { VideoLoop } from './video-loop';
import { RevealSection, RevealItem } from './reveal';

/*
 * ClosingScene — simple rounded container, mobile-first.
 *
 * Video (access.mp4) is a pre-rendered loop of the AccessComposition. One
 * 16:9 asset covers all breakpoints via `object-cover` — the composition
 * was authored with a centre safe zone so nothing important gets cropped
 * at 4:5 mobile.
 *
 * Container aspect ratio: 16:9 at every breakpoint.
 *
 * Earlier revisions used `aspect-[4/5]` on mobile "for vertical presence", but
 * the underlying asset (access.mp4) is a 16:9 loop and `object-cover` was
 * shedding ~55% of the frame width on phones — so the user only ever saw the
 * dead centre of the composition. Matching container aspect to source aspect
 * removes the crop entirely; the video scales proportionally with viewport
 * width, no matter how narrow the device.
 */

export function ClosingScene() {
  const t = useTranslations('marketing.landing.closing');
  return (
    <RevealSection className="mx-auto max-w-[1080px] px-4 pb-16 pt-8 sm:px-6 sm:pb-20 lg:max-w-[1360px] lg:px-8 lg:pb-28 lg:pt-12">
      {/* Header — quick lead-in.
          Mobile spacing:
            • mb-8 mobile (was mb-6) — the video block below is visually
              massive; a tighter mb-6 made the heading look glued to it.
            • Eyebrow→heading gap tightened to mt-1.5 (was mt-2) so the eyebrow
              behaves as a kicker on the heading, not a separated line.
          Mobile heading: floor 1.75rem (28px), not 1.5rem (24px).
          Desktop cap now 3.25rem so the heading has real weight next to the
          16:9 video card that follows. */}
      <RevealItem delay={0} className="mb-8 max-w-2xl lg:mb-10 lg:max-w-3xl">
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
      </RevealItem>

      {/* The video container — 16:9 at every breakpoint so the video is
          never cropped. On lg+ we cap the width so the video's height
          (width * 9/16) stays under ~520px; without it a 1360px viewport
          produces a ~723px-tall video that dwarfs the CTA row below. */}
      <RevealItem
        delay={0.12}
        className="relative mx-auto w-full overflow-hidden rounded-3xl bg-surface-muted shadow-[0_1px_2px_rgba(0,0,0,0.04),0_30px_80px_-30px_rgba(22,196,127,0.32)] ring-1 ring-black/[0.05] dark:ring-white/[0.08] aspect-video sm:rounded-[36px] lg:max-w-[1080px] lg:rounded-[44px]"
      >
        <VideoLoop
          src="/videos/access.mp4"
          fallback={<ReducedFallback />}
        />
      </RevealItem>

      {/* Buttons row — sits BELOW the video with generous padding.
          Mobile: mt-6 (24px) between video and CTA card, px-5 py-5 interior so
          the copy has room to breathe next to the stacked buttons. gap-4
          between blurb and buttons (was 3) — the button stack is visually
          heavier on mobile and needs more separation. */}
      <RevealItem
        delay={0.24}
        className="mx-auto mt-6 flex flex-col items-stretch gap-4 rounded-3xl bg-surface-elevated px-5 py-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] ring-1 ring-black/[0.04] dark:ring-white/[0.08] sm:mt-8 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-5 lg:max-w-[1080px]"
      >
        {/* Blurb copy: 15px mobile (up from 14px). The lead-in "Gratuit, sans
            carte bancaire." is the actual value proposition of this section,
            so it earns a real reading size on small screens rather than the
            caption-adjacent 14px. Desktop stays at 13px because there the
            blurb sits alongside the buttons in a single row and needs to yield
            visual weight to the CTAs. `text-pretty` keeps the two-word "en
            un clic." tail from orphaning on a 320-360px screen. */}
        <div
          className="text-[15px] leading-relaxed text-text-secondary sm:max-w-md sm:text-[13px] sm:leading-normal"
          style={{ textWrap: 'pretty' }}
        >
          <span className="font-semibold text-text">{t('blurbBold')}</span>{' '}
          {t('blurbRest')}
        </div>
        <div className="flex flex-col-reverse items-stretch gap-2.5 sm:flex-row sm:items-center sm:gap-3">
          <Link
            href="/login"
            className="inline-flex h-11 items-center justify-center rounded-full border border-border bg-surface px-5 text-[14px] font-semibold text-text transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
          >
            {t('resume')}
          </Link>
          <Link
            href="/signup"
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary-600 px-5 text-[14px] font-semibold text-white shadow-[0_6px_20px_rgba(26,136,255,0.35)] transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
          >
            {t('unlock')}
          </Link>
        </div>
      </RevealItem>
    </RevealSection>
  );
}

function ReducedFallback() {
  const t = useTranslations('marketing.landing.closing');
  // Reduced-motion fallback: content sized to fit inside a 16:9 container at
  // every viewport width. At 320px that's a 180px-tall crate, so the type
  // scale floors at 1.125rem and the vertical rhythm is tight (mt-2 / mt-3).
  // Headline breaks are removed so the line wraps naturally on narrow crates.
  return (
    <div className="grid h-full w-full place-items-center p-4 text-center sm:p-6">
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-text-tertiary sm:text-[11px]">
          {t('fallbackKicker')}
        </div>
        <div
          className="mt-2 font-display font-bold text-text sm:mt-3"
          style={{
            fontSize: 'clamp(1.125rem, 3.2vw, 2.25rem)',
            letterSpacing: '-0.02em',
            lineHeight: 1.15,
            textWrap: 'balance',
          }}
        >
          {t('fallbackHeading')}
        </div>
        <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-[#E6FAF1] px-3 py-1 text-[11px] font-semibold text-[#0B8155] dark:bg-[#0B2820] dark:text-[#6ECFA9] sm:mt-4 sm:py-1.5 sm:text-[12px]">
          <span className="h-1.5 w-1.5 rounded-full bg-secondary-500" />
          {t('fallbackBadge')}
        </div>
      </div>
    </div>
  );
}

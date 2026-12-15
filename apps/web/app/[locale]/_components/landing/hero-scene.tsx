'use client';

import { useTranslations } from 'next-intl';
import { ArrowRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { VideoLoop } from './video-loop';

/*
 * HeroScene — video panel with buttons overlaid at bottom-center.
 *
 * Adaptive per breakpoint using STATIC Tailwind aspect classes:
 *   < 640px  · 4:5  portrait (mobile)
 *   ≥ 640px  · 1:1  square (tablet)
 *   ≥ 1024px · 16:9 landscape (desktop)
 *
 * The video (`rythme.mp4`) is a pre-rendered 16:9 loop of the Rythme
 * composition — `object-cover` picks whatever fills the container at each
 * breakpoint. The composition's center safe zone was authored for this
 * exact purpose so nothing important gets cropped.
 *
 */

// eslint-disable-next-line @typescript-eslint/no-unused-vars
interface HeroSceneProps {
  lastScanRelative: string;
  jobsCountLive: number;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function HeroScene(_props: HeroSceneProps) {
  const t = useTranslations('marketing.landing.hero');
  return (
    // On desktop (lg+) the hero fills the first viewport: the section is
    // sized to min-h-[100dvh] and centred, and the video card is height-
    // clamped to (viewport − nav − vertical padding) so its 16:9 aspect
    // never pushes the CTA overlay below the fold. Mobile/tablet keep
    // their aspect-driven sizing untouched.
    <section className="mx-auto flex max-w-[1200px] flex-col justify-center px-3 pt-10 pb-12 sm:px-6 sm:pt-14 sm:pb-14 lg:min-h-[calc(100dvh-5rem)] lg:max-w-[1360px] lg:px-8 lg:pt-12 lg:pb-8">
      <div
        // Desktop sizing note: we derive max-w from viewport HEIGHT so the
        // 16:9 aspect always fits inside (100dvh − nav − section padding).
        // (100dvh − 8rem) × 16/9 is the widest the card can be while still
        // fitting vertically; parent max-w (1200/1360) caps horizontally on
        // ultra-wide viewports. This gives us the "video visible on first
        // load, no scroll" contract without relying on max-height clamping
        // that some browsers apply inconsistently to aspect-ratio boxes.
        className="relative mx-auto w-full overflow-hidden rounded-[28px] bg-surface-muted ring-1 ring-black/[0.06] dark:ring-white/[0.08] aspect-[4/5] sm:aspect-square sm:rounded-[36px] lg:aspect-video lg:max-w-[calc((100dvh-8rem)*16/9)] lg:rounded-[44px]"
        style={{
          boxShadow:
            '0 1px 2px rgba(0,0,0,0.04), 0 30px 80px -30px rgba(26,136,255,0.28), 0 20px 60px -30px rgba(255,138,0,0.16)',
        }}
      >
        <VideoLoop
          src="/videos/rythme.mp4"
          fallback={<ReducedFallback />}
        />

        {/* Buttons — overlaid at bottom-center of the video, Vercel-dark styling. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-[5] flex justify-center">
          <div className="pointer-events-auto flex items-center gap-2 rounded-full bg-white/85 dark:bg-neutral-900/85 p-2 shadow-[0_10px_30px_-10px_rgba(0,0,0,0.25)] ring-1 ring-black/[0.06] dark:ring-white/[0.08] backdrop-blur-xl sm:p-1.5">
            <Link
              href="/login"
              className="inline-flex h-11 items-center gap-1 rounded-full px-4 text-[14px] font-semibold text-text transition-colors hover:bg-black/[0.05] dark:hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
            >
              {t('resume')}
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-11 items-center gap-1.5 rounded-full bg-neutral-950 px-5 text-[14px] font-semibold text-white shadow-[0_4px_14px_rgba(0,0,0,0.25)] transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
            >
              {t('unlock')}
              <ArrowRight aria-hidden="true" className="h-3.5 w-3.5 rtl:-scale-x-100" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

function ReducedFallback() {
  const t = useTranslations('marketing.landing.hero');
  return (
    <div className="grid h-full w-full place-items-center bg-surface p-6 text-center">
      <div>
        <div
          className="font-display tabular-nums font-bold text-text"
          style={{
            fontSize: 'clamp(3rem, 10vw, 8rem)',
            letterSpacing: '-0.05em',
            lineHeight: 0.9,
          }}
        >
          3 217
        </div>
        <div className="mt-4 text-[15px] leading-relaxed text-text-secondary">
          {t('fallbackJobs')} · <span className="font-semibold text-[#0B8155] dark:text-[#6ECFA9]">{t('fallbackFree')}</span>
        </div>
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Handshake,
  Database,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { RevealSection, RevealItem } from './reveal';

/*
 * NumbersScene — five verifiable numbers, bento grid.
 *
 * Polish pass (2026-07-16, second):
 *   • Wider gutters (gap-4 → gap-6 → gap-8) so each cell reads as a discrete
 *     object rather than a compartment of a single slab.
 *   • Unified elevation: all cards carry the same soft resting shadow and lift
 *     on hover (both shadow and a 1px translateY). One motion language.
 *   • Each card now leads with an icon + kicker pill so the eye can scan the
 *     grid before it reads any number.
 *   • Anchor card ("3 092"): outlined pill with a live teal dot; a ghosted
 *     sparkline sits behind the number as ambient context; an "arrow up-right"
 *     glyph in the bottom-right suggests "there's a full list to view".
 *   • Sponsor card ("27") and Source card ("6"): comma-separated lists become
 *     tag rows (pills) so the roster feels like structured data instead of
 *     prose crammed into a caption.
 *   • Price card ("0 DA"): kicker becomes an outlined "STATUT DU JOUR" pill
 *     with a green check, so the "0" reads as a positive status rather than
 *     a missing value.
 *   • Cadence card ("8h"): "8" is now display-massive with a nested small "h",
 *     paired with a clock glyph and a timestamp footer.
 *
 * Kept intentionally out of scope:
 *   • Animated "spotlight" backgrounds — would run motion on every card
 *     forever, contradicting the reduced-motion / low-end-device discipline
 *     the reveal primitives were built for.
 *   • Full-page grain texture — the surrounding sections are on flat white;
 *     a section-only noise pattern would look like a stray decoration.
 *
 * Real numbers (verified 2026-07-16):
 *   himalayasTotal    — himalayas.app/jobs/api totalCount (SSR fetch, page.tsx)
 *   27                — src/sources/ats/companies.ts entries
 *   activeJobsCount   — live count(*) from Supabase where status='active'
 *   activeSourcesCount— distinct source_name from Supabase where status='active'
 *   8h                — .github/workflows/fetch-jobs.yml cron cadence
 *   0                 — pricing today
 *
 * Fallback rule: `activeJobsCount` / `activeSourcesCount` may be `null` if the
 * Supabase query failed. Never render "0" for a failed query — that lies to
 * the visitor about how much data we have. Render "—" instead. (formatNum
 * below.)
 */

interface NumbersSceneProps {
  himalayasTotal: number;
  atsCompaniesCount: number;
  activeJobsCount: number | null;
  activeSourcesCount: number | null;
}

const NUMBER_FMT = new Intl.NumberFormat('fr-FR');

/** Render a live count with an em-dash fallback for query failures.
 *
 * `NUMBER_FMT.format` on Node's ICU emits U+202F (NARROW NO-BREAK SPACE) as
 * the thousands separator. This is technically correct fr-FR, but it's the
 * single most-common Next.js SSR hydration mismatch — the character can be
 * re-normalized during client parsing, so React's hydration string compare
 * fails with "Text content does not match server-rendered HTML." We
 * normalize to the regular NO-BREAK SPACE (U+00A0), which is visually
 * identical and round-trips through every parser we care about. */
function formatNum(n: number | null): string {
  if (n == null) return '—';
  // U+202F (NARROW NO-BREAK SPACE) → U+00A0 (NO-BREAK SPACE). Explicit
  // escapes so the intent survives editor/encoding round-trips (a previous
  // version of this line had both sides collapsed to plain U+0020, making
  // the replace a no-op and re-introducing the hydration mismatch).
  return NUMBER_FMT.format(n).replace(/ /g, ' ');
}

// Shared elevation language for every card — subtle resting shadow, a
// larger diffused lift on hover with a 1px raise. Kept as a constant so the
// grid feels like one system rather than five independently-shadowed cards.
// The `snap-start shrink-0 basis-[88%]` prefix is for the mobile carousel
// (below sm): each card takes 88% of the viewport width so 12% of the next
// card peeks in as an affordance that there's more to scroll. At ≥ sm the
// class explicitly reverts to grid sizing.
const CARD_BASE =
  'group relative flex flex-col justify-between overflow-hidden rounded-3xl p-5 sm:p-7 ring-1 ring-black/[0.05] dark:ring-white/[0.08] ' +
  'snap-start shrink-0 basis-[88%] sm:basis-auto sm:shrink ' +
  'shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_30px_-18px_rgba(15,23,42,0.10)] ' +
  'transition-[transform,box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ' +
  'hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(15,23,42,0.05),0_24px_50px_-24px_rgba(15,23,42,0.22)]';

const SPONSORS = ['Stripe', 'Airbnb', 'Notion', 'Figma', 'Databricks'];
const SOURCES = ['Remotive', 'RemoteOK', 'Himalayas', 'Jobicy', 'Arbeitnow', 'ATS'];

const CARD_COUNT = 5;

export function NumbersScene({
  himalayasTotal,
  atsCompaniesCount,
  activeJobsCount,
  activeSourcesCount,
}: NumbersSceneProps) {
  const t = useTranslations('marketing.landing.numbers');
  // ── Carousel state (mobile only) ─────────────────────────────────────
  // The scroller ref points to the flex row that becomes a grid at ≥ sm.
  // `active` tracks which card is snap-aligned; it drives both the dot
  // indicator and the disabled state on the prev/next arrows. Detection
  // uses an IntersectionObserver rooted on the scroller, so it updates
  // whether the user swiped or tapped an arrow. Grid mode at ≥ sm never
  // triggers the observer (cards aren't horizontally offset) so active
  // stays at 0 harmlessly.
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const cards = Array.from(scroller.children) as HTMLElement[];
    if (!cards.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        // Pick the entry with the highest intersection ratio — that's the
        // card most centred in view. Threshold set high so swiping past
        // doesn't jitter the active dot between two neighbours.
        let best: IntersectionObserverEntry | null = null;
        for (const entry of entries) {
          if (!best || entry.intersectionRatio > best.intersectionRatio) {
            best = entry;
          }
        }
        if (best && best.intersectionRatio > 0.55) {
          const idx = cards.indexOf(best.target as HTMLElement);
          if (idx !== -1) setActive(idx);
        }
      },
      { root: scroller, threshold: [0.55, 0.75, 1] },
    );
    for (const card of cards) observer.observe(card);
    return () => observer.disconnect();
  }, []);

  // Scroll a specific card into the scroller's start edge. `scrollIntoView`
  // respects the CSS `scroll-padding` on the scroller, so snap position and
  // programmatic position land on the same pixel. `block: 'nearest'` keeps
  // page vertical scroll untouched when the carousel is already in view.
  const scrollToIndex = useCallback((idx: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const card = scroller.children[idx] as HTMLElement | undefined;
    if (!card) return;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'start' });
  }, []);

  return (
    <RevealSection
      id="chiffres"
      className="mx-auto max-w-[1200px] px-4 py-14 sm:px-6 sm:py-18 lg:max-w-[1360px] lg:px-8 lg:py-24"
    >
      {/* On desktop the heading + intro get a 12-col split (heading 6 /
          intro 6) so the eyebrow-less heading isn't stranded against a
          full-width bento. Mobile/tablet stay stacked. */}
      <RevealItem delay={0} className="mb-8 max-w-2xl sm:mb-10 lg:mb-14 lg:grid lg:max-w-none lg:grid-cols-12 lg:items-end lg:gap-16">
        <h2
          className="font-display font-semibold text-text lg:col-span-6"
          style={{
            fontSize: 'clamp(1.5rem, 3.2vw, 3.25rem)',
            lineHeight: 1.05,
            letterSpacing: '-0.03em',
            textWrap: 'balance',
          }}
        >
          {t('heading')}
        </h2>
        <p
          className="mt-3 max-w-[62ch] text-text-secondary lg:col-span-6 lg:mt-0 lg:pb-1.5"
          style={{
            fontSize: 'clamp(0.9375rem, 0.9rem + 0.2vw, 1.0625rem)',
            lineHeight: 1.55,
            textWrap: 'pretty',
          }}
        >
          {t('intro')}
        </p>
      </RevealItem>

      {/*
       * Bento — mobile is a native scroll-snap CAROUSEL (the small cards
       * carry pill lists that need > 240px to breathe, and stacking five
       * of them vertically felt endless on a phone). At ≥ sm the same
       * container morphs into the 3-col bento grid with anchor spanning
       * 2×2 — one DOM tree, two layout systems, driven purely by
       * Tailwind's `flex sm:grid` split.
       *   mobile   │ horizontal snap-x carousel, 88% viewport per card
       *   ≥ sm     │ [A A B] [A A C] [D E E]
       */}

      {/* ── Carousel controls — arrows ABOVE ─────────────────────────── */}
      <div className="mb-4 flex items-center justify-between gap-3 sm:hidden">
        <p className="text-[12px] font-medium tabular-nums text-text-tertiary">
          <span className="text-text">{active + 1}</span>
          <span className="mx-1 text-text-tertiary/60">{t('positionSeparator')}</span>
          {CARD_COUNT}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => scrollToIndex(Math.max(0, active - 1))}
            disabled={active === 0}
            aria-label={t('prevCard')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-text-secondary shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-[opacity,background-color] duration-200 hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" strokeWidth={2.25} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => scrollToIndex(Math.min(CARD_COUNT - 1, active + 1))}
            disabled={active === CARD_COUNT - 1}
            aria-label={t('nextCard')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-surface text-text-secondary shadow-[0_1px_2px_rgba(15,23,42,0.06)] transition-[opacity,background-color] duration-200 hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/*
       * The scroller — the only element whose classes flip between flex
       * (mobile carousel) and grid (≥ sm bento). Notes:
       *   • `-mx-4 px-4` on mobile lets the carousel bleed to the page
       *     edge; the padding then re-inset ensures the first card starts
       *     flush with parent content, and last-card scroll-end works.
       *   • Scrollbar is hidden on mobile — the dots below already reveal
       *     position + total, and a native bar looks tacky on a card row.
       *   • `overscroll-x-contain` prevents horizontal swipes from
       *     triggering back-navigation gestures on iOS.
       */}
      <div
        ref={scrollerRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={t('carouselAriaLabel')}
        className="-mx-4 flex snap-x snap-mandatory scroll-pl-4 gap-4 overflow-x-auto scroll-smooth px-4 pb-1 [-webkit-overflow-scrolling:touch] [scrollbar-width:none] overscroll-x-contain [&::-webkit-scrollbar]:hidden sm:mx-0 sm:grid sm:grid-cols-3 sm:scroll-pl-0 sm:gap-6 sm:overflow-x-visible sm:px-0 sm:pb-0 lg:gap-8"
      >
        {/* ── Anchor: live count of active jobs on GlobalEmploi ─────────── */}
        <RevealItem
          as="article"
          delay={0.12}
          className={`bg-[#FBFCFA] dark:bg-[#0A2429] sm:col-span-2 sm:row-span-2 ${CARD_BASE}`}
        >
          {/* Ghosted sparkline — pure decoration, sits behind the number for
              ambient context. Kept at low opacity so it never fights the
              digit for the eye. `aria-hidden` because it's decorative.
              Path is a smooth bezier of 24 tick points normalized to the
              viewBox — a placeholder trend, not live data. */}
          <svg
            aria-hidden="true"
            viewBox="0 0 400 120"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-x-0 top-[42%] h-24 w-full opacity-[0.14] dark:opacity-[0.22]"
          >
            <defs>
              <linearGradient id="ne-sparkline" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0087A0" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#0087A0" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0,90 C30,80 45,60 70,62 C95,64 110,88 140,84 C170,80 185,50 215,48 C245,46 260,72 290,68 C320,64 335,34 365,32 L400,28 L400,120 L0,120 Z"
              fill="url(#ne-sparkline)"
            />
            <path
              d="M0,90 C30,80 45,60 70,62 C95,64 110,88 140,84 C170,80 185,50 215,48 C245,46 260,72 290,68 C320,64 335,34 365,32 L400,28"
              fill="none"
              stroke="#0087A0"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>

          <div className="relative space-y-3 sm:space-y-4">
            {/* Kicker — outlined pill with a pulsing teal dot. Announces the
                card as "live". Uses the same tint family as the rest of the
                card so it reads as part of the surface, not stuck on it. */}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0087A0]/25 bg-white/70 py-1 pl-1.5 pr-2.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#006E82] backdrop-blur-sm dark:border-[#7DCFE0]/25 dark:bg-white/[0.06] dark:text-[#7DCFE0]">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#0087A0] opacity-60 dark:bg-[#7DCFE0]" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[#0087A0] dark:bg-[#7DCFE0]" />
              </span>
              {t('anchor.kicker')}
            </span>
            <p
              className="font-display tabular-nums font-semibold text-[#0087A0] dark:text-[#7DCFE0]"
              style={{
                fontSize: 'clamp(3.5rem, 11vw, 8rem)',
                lineHeight: 0.88,
                letterSpacing: '-0.03em',
              }}
            >
              {formatNum(activeJobsCount)}
            </p>
          </div>
          <div className="relative mt-6 space-y-2 sm:mt-8">
            <p
              className="max-w-md font-semibold text-text"
              style={{
                fontSize: 'clamp(1.0625rem, 1.5vw, 1.375rem)',
                lineHeight: 1.3,
                letterSpacing: '-0.015em',
              }}
            >
              {t('anchor.headline')}
            </p>
            <p
              className="max-w-[52ch] text-text-secondary"
              style={{
                fontSize: 'clamp(0.9375rem, 0.9rem + 0.15vw, 1rem)',
                lineHeight: 1.6,
                textWrap: 'pretty',
              }}
            >
              {t('anchor.subtext', {
                himalayasTotal: formatNum(himalayasTotal),
                atsCompaniesCount,
              })}
            </p>
          </div>

          {/* "There's more" affordance in the bottom-right. Static glyph, no
              hover motion — the whole card already lifts on hover, this just
              gives the eye a place to land. */}
          <Link
            href="/jobs"
            aria-label={t('anchor.viewAllAriaLabel')}
            className="absolute bottom-4 end-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#0087A0]/25 bg-white/80 text-[#0087A0] backdrop-blur-sm transition-colors hover:border-[#0087A0]/50 hover:bg-white dark:border-[#7DCFE0]/25 dark:bg-white/[0.08] dark:text-[#7DCFE0] dark:hover:bg-white/[0.14] sm:bottom-6 sm:end-6"
          >
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" strokeWidth={2.25} />
          </Link>
        </RevealItem>

        {/* ── Sponsors ─────────────────────────────────────────────────── */}
        <RevealItem
          as="article"
          delay={0.20}
          className={`bg-[#FFF8ED] dark:bg-[#2A1F0D] ${CARD_BASE}`}
        >
          {/* Subtle warm gradient in the bottom-left corner — carries the
              "sponsorship / partnership" temperature without a full tint. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-16 -left-16 h-40 w-40 rounded-full bg-gradient-to-tr from-[#F5B26A]/30 to-transparent blur-2xl dark:from-[#EEC28A]/20"
          />
          <div className="relative flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F5E4C5] text-[#A85D00] dark:bg-[#3A2A10] dark:text-[#EEC28A]">
              <Handshake aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <p
              className="font-display tabular-nums font-semibold text-[#A85D00] dark:text-[#EEC28A]"
              style={{
                fontSize: 'clamp(2.5rem, 5vw, 4rem)',
                lineHeight: 0.9,
                letterSpacing: '-0.025em',
              }}
            >
              {atsCompaniesCount}
            </p>
          </div>
          <div className="relative mt-5 space-y-3">
            <div className="space-y-1.5">
              <p
                className="font-semibold text-text"
                style={{
                  fontSize: 'clamp(0.9375rem, 1.15vw, 1.0625rem)',
                  lineHeight: 1.3,
                  letterSpacing: '-0.01em',
                }}
              >
                {t('sponsors.headline')}
              </p>
              <p
                className="text-text-secondary"
                style={{ fontSize: '12.5px', letterSpacing: '0.01em' }}
              >
                {t('sponsors.subtext', { atsCompaniesCount })}
              </p>
            </div>
            <ul className="flex flex-wrap gap-1.5">
              {SPONSORS.map((name) => (
                <li
                  key={name}
                  className="rounded-full border border-[#A85D00]/15 bg-white/70 px-2.5 py-1 text-[11.5px] font-medium text-[#7A4300] dark:border-[#EEC28A]/20 dark:bg-white/[0.05] dark:text-[#EEC28A]"
                >
                  {name}
                </li>
              ))}
              <li
                aria-hidden="true"
                className="rounded-full border border-dashed border-[#A85D00]/25 bg-transparent px-2.5 py-1 text-[11.5px] font-medium text-[#A85D00]/80 dark:border-[#EEC28A]/25 dark:text-[#EEC28A]/70"
              >
                +22
              </li>
            </ul>
          </div>
        </RevealItem>

        {/* ── Live source count ────────────────────────────────────────── */}
        <RevealItem
          as="article"
          delay={0.28}
          className={`bg-[#EEF5FF] dark:bg-[#0D1D33] ${CARD_BASE}`}
        >
          <div className="relative flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#DCE9FF] text-[#0057B8] dark:bg-[#132D50] dark:text-[#8FB6ED]">
              <Database aria-hidden="true" className="h-5 w-5" strokeWidth={1.75} />
            </span>
            <p
              className="font-display tabular-nums font-semibold text-[#0057B8] dark:text-[#8FB6ED]"
              style={{
                fontSize: 'clamp(2.5rem, 5vw, 4rem)',
                lineHeight: 0.9,
                letterSpacing: '-0.025em',
              }}
            >
              {formatNum(activeSourcesCount)}
            </p>
          </div>
          <div className="relative mt-5 space-y-3">
            <p
              className="font-semibold text-text"
              style={{
                fontSize: 'clamp(0.9375rem, 1.15vw, 1.0625rem)',
                lineHeight: 1.3,
                letterSpacing: '-0.01em',
              }}
            >
              {t('sources.headline')}
            </p>
            <ul className="flex flex-wrap gap-1.5">
              {SOURCES.map((name) => (
                <li
                  key={name}
                  className="rounded-full border border-[#0057B8]/15 bg-white/70 px-2.5 py-1 text-[11.5px] font-medium text-[#0057B8] dark:border-[#8FB6ED]/20 dark:bg-white/[0.05] dark:text-[#8FB6ED]"
                >
                  {name}
                </li>
              ))}
            </ul>
          </div>
        </RevealItem>

        {/* ── Price: 0 DA ──────────────────────────────────────────────── */}
        <RevealItem
          as="article"
          delay={0.36}
          className={`bg-[#EBFAF3] dark:bg-[#0B2820] ${CARD_BASE}`}
        >
          <div className="relative space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0B8155]/25 bg-white/70 py-1 ps-1.5 pe-2.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#0B8155] dark:border-[#6ECFA9]/25 dark:bg-white/[0.06] dark:text-[#6ECFA9]">
              <CheckCircle2 aria-hidden="true" className="h-3 w-3" strokeWidth={2.5} />
              {t('price.kicker')}
            </span>
            <p
              className="font-display tabular-nums font-semibold text-[#0B8155] dark:text-[#6ECFA9]"
              style={{
                fontSize: 'clamp(2.5rem, 5vw, 4rem)',
                lineHeight: 0.9,
                letterSpacing: '-0.025em',
              }}
            >
              0
              <span
                aria-hidden="true"
                className="ms-1 font-semibold"
                style={{ fontSize: '0.42em', letterSpacing: '-0.01em', opacity: 0.8 }}
              >
                {t('price.unit')}
              </span>
            </p>
          </div>
          <div className="relative mt-5 space-y-1.5">
            <p
              className="font-semibold text-text"
              style={{
                fontSize: 'clamp(0.9375rem, 1.15vw, 1.0625rem)',
                lineHeight: 1.3,
                letterSpacing: '-0.01em',
              }}
            >
              {t('price.headline')}
            </p>
            <p
              className="text-text-secondary"
              style={{ fontSize: '13px', lineHeight: 1.55 }}
            >
              {t('price.subtext')}
            </p>
          </div>
        </RevealItem>

        {/* ── Cadence: 8h ──────────────────────────────────────────────── */}
        <RevealItem
          as="article"
          delay={0.44}
          className={`bg-[#FFF0F3] dark:bg-[#2A0D14] sm:col-span-2 ${CARD_BASE}`}
        >
          <div className="relative space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B11C46]/25 bg-white/70 py-1 ps-1.5 pe-2.5 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#B11C46] dark:border-[#F0A0B0]/25 dark:bg-white/[0.06] dark:text-[#F0A0B0]">
              <Clock aria-hidden="true" className="h-3 w-3" strokeWidth={2.5} />
              {t('cadence.kicker')}
            </span>
            {/* Massive "8" with a nested small "h" — the "8" carries the
                visual weight, the "h" is a superscript-scale suffix so the
                measurement reads as a single glyph pair, not two disparate
                characters. */}
            <p className="font-display tabular-nums font-semibold text-[#B11C46] dark:text-[#F0A0B0]">
              <span
                style={{
                  fontSize: 'clamp(3.25rem, 7vw, 5.5rem)',
                  lineHeight: 0.85,
                  letterSpacing: '-0.035em',
                }}
              >
                8
              </span>
              <span
                aria-hidden="true"
                className="ms-0.5 font-semibold"
                style={{
                  fontSize: 'clamp(1.25rem, 2.4vw, 1.75rem)',
                  letterSpacing: '-0.02em',
                  opacity: 0.85,
                }}
              >
                h
              </span>
            </p>
          </div>
          <div className="relative mt-5 space-y-1.5">
            <p
              className="font-semibold text-text"
              style={{
                fontSize: 'clamp(0.9375rem, 1.15vw, 1.0625rem)',
                lineHeight: 1.3,
                letterSpacing: '-0.01em',
              }}
            >
              {t('cadence.headline')}
            </p>
            <p
              className="text-text-secondary"
              style={{ fontSize: '13px', lineHeight: 1.55 }}
            >
              {t('cadence.subtext')}
            </p>
            <p
              className="pt-0.5 font-mono text-text-tertiary"
              style={{ fontSize: '11px', letterSpacing: '0.02em' }}
            >
              cron · 0 */8 * * *
            </p>
          </div>
        </RevealItem>
      </div>

      {/* ── Carousel dot indicators — BELOW the strip ────────────────── */}
      <div
        className="mt-5 flex items-center justify-center gap-2 sm:hidden"
        role="tablist"
        aria-label={t('tablistAriaLabel')}
      >
        {Array.from({ length: CARD_COUNT }, (_, i) => {
          const isActive = i === active;
          return (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={t('cardTabLabel', { index: i + 1, total: CARD_COUNT })}
              onClick={() => scrollToIndex(i)}
              className={`h-1.5 rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                isActive
                  ? 'w-6 bg-text'
                  : 'w-1.5 bg-border-strong hover:bg-text-tertiary'
              }`}
            />
          );
        })}
      </div>
    </RevealSection>
  );
}

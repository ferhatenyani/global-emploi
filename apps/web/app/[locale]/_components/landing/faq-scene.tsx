'use client';

import { useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { ChevronDown } from 'lucide-react';
import { RevealSection, RevealItem } from './reveal';

/*
 * FAQ — elevated card, unified icon system, quieter answer typography.
 *
 * Structure:
 *   – Whole accordion lives inside a single elevated card (#FAFAFA), soft
 *     large-radius shadow, generous interior padding. That framing turns the
 *     six rows from a bare list into a discrete "reference" object.
 *   – One rule between rows only (no top / bottom rule) so the card edges
 *     define the outer boundary.
 *   – Each row has a min-height 56–60px, so the whole strip is always a
 *     comfortable tap target on phones.
 *
 * Icon system (unified — replaces the previous per-item colored chevrons):
 *   – Closed: outlined circle, muted grey ring, muted chevron ↓.
 *   – Open:   solid teal circle (#00C896), white chevron rotated 180°.
 *   Coloured / red / orange indicators were misleading — they read as error
 *   states on a static FAQ.
 *
 * Typography:
 *   – Question: unchanged weight, slightly looser leading.
 *   – Answer:   text-neutral-700 (charcoal) instead of pure black — softer
 *     contrast on the tinted card bg. Long comma-separated lists inherit a
 *     hair of letter-spacing to avoid the "wall of proper nouns" look.
 *
 * Interaction:
 *   – On expand, the row scrolls into the viewport centre (only if the
 *     answer is not already fully in view). Uses smooth scroll; respects
 *     `prefers-reduced-motion` via the CSS media query the browser applies
 *     to `scroll-behavior: smooth` automatically.
 *   – Chevron rotation animates on a spring-y ease-out curve; the disclosure
 *     panel uses the grid-rows [0fr→1fr] trick so height animates without
 *     any max-height guessing.
 *
 * Full a11y preserved: aria-expanded / aria-controls / aria-labelledby on
 * every question / panel pair.
 */

type ItemKey = 'algeria' | 'free' | 'alerts' | 'apply' | 'sources' | 'privacy';
const ITEM_KEYS: ItemKey[] = ['algeria', 'free', 'alerts', 'apply', 'sources', 'privacy'];

// Teal accent — active-state colour for the disclosure chevron.
const TEAL = '#00C896';
const TEAL_RING = 'rgba(0, 200, 150, 0.30)';

export function FaqScene() {
  const t = useTranslations('marketing.landing.faq');
  const [open, setOpen] = useState<number | null>(0);
  const ITEMS_BASE_DELAY = 0.15;
  const ITEM_STEP = 0.06;

  // Build items list from translation namespace. Only the "algeria" item uses
  // the split before/cities/after shape (the cities span gets its own tracking
  // treatment); the rest are plain strings.
  const items: Array<{ key: ItemKey; q: string; a: ReactNode }> = ITEM_KEYS.map((key) => {
    const q = t(`items.${key}.q`);
    if (key === 'algeria') {
      return {
        key,
        q,
        a: (
          <>
            {t('items.algeria.aBefore')}
            <span
              className="text-text-secondary"
              style={{ letterSpacing: '0.02em' }}
            >
              {t('items.algeria.aCities')}
            </span>
            {t('items.algeria.aAfter')}
          </>
        ),
      };
    }
    return { key, q, a: t(`items.${key}.a`) };
  });

  function handleToggle(i: number) {
    const isOpen = open === i;
    setOpen(isOpen ? null : i);
    if (!isOpen) {
      // Wait one frame so the panel has started expanding, then scroll the
      // row into the viewport centre. `scroll-behavior: smooth` respects
      // prefers-reduced-motion automatically.
      requestAnimationFrame(() => {
        const el = document.getElementById(`faq-button-${i}`);
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }
  }

  return (
    <RevealSection
      id="faq"
      className="mx-auto max-w-[1280px] px-4 py-14 sm:max-w-3xl sm:px-8 sm:py-20 lg:max-w-[1360px] lg:px-8 lg:py-24"
    >
      {/* Desktop split: heading column (sticky-ish, sits on the left) + the
          accordion card on the right. Below lg the layout collapses to the
          same centred 720px column it already ships. */}
      <div className="mx-auto max-w-[720px] lg:mx-0 lg:grid lg:max-w-none lg:grid-cols-12 lg:gap-16 xl:gap-20">
        <RevealItem delay={0} className="mb-6 sm:mb-8 lg:col-span-5 lg:mb-0 lg:self-start lg:pt-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-tertiary sm:text-[12px]">
            {t('eyebrow')}
          </p>
          <h2
            className="mt-1.5 font-display font-semibold text-text sm:mt-2"
            style={{
              fontSize: 'clamp(1.5rem, 3.2vw, 3.5rem)',
              lineHeight: 1.05,
              letterSpacing: '-0.03em',
              textWrap: 'balance',
            }}
          >
            {t('heading')}
          </h2>
          {/* Desktop-only supporting caption — gives the heading column a
              second gravity beat below the h2 so the split reads intentional
              on a 1440px screen instead of "empty left, full right". */}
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

        {/* Elevated card container. Off-white bg lifts off the page white;
            large radius + wide interior padding turn the accordion into a
            discrete, framed object. Ring is a hair, not a border, so the
            shadow does the elevation work. */}
        <RevealItem
          delay={0.08}
          className="rounded-3xl bg-[#FAFAFA] px-2 py-2 shadow-[0_4px_20px_rgba(15,23,42,0.05)] ring-1 ring-black/[0.04] dark:bg-white/[0.03] dark:shadow-[0_4px_20px_rgba(0,0,0,0.30)] dark:ring-white/[0.06] sm:px-4 sm:py-3 lg:col-span-7 lg:px-3 lg:py-3"
        >
          <ul>
            {items.map((item, i) => {
              const isOpen = open === i;
              const isLast = i === items.length - 1;
              return (
                <RevealItem
                  key={item.key}
                  as="li"
                  delay={ITEMS_BASE_DELAY + i * ITEM_STEP}
                  className={
                    isLast
                      ? ''
                      : 'border-b border-border'
                  }
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${i}`}
                    id={`faq-button-${i}`}
                    onClick={() => handleToggle(i)}
                    className="group flex min-h-[60px] w-full items-center gap-3 rounded-xl px-3 py-4 text-start transition-colors duration-200 ease-out hover:bg-[#F1F3F5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:hover:bg-white/[0.04] sm:min-h-[64px] sm:gap-4 sm:px-4 sm:py-5"
                  >
                    <span
                      className="min-w-0 flex-1 font-semibold text-text"
                      style={{
                        fontSize: 'clamp(0.9375rem, 1.35vw, 1.0625rem)',
                        lineHeight: 1.45,
                        letterSpacing: '-0.01em',
                      }}
                    >
                      {item.q}
                    </span>
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-[background-color,border-color,color,transform,box-shadow] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                        isOpen ? 'text-white' : 'text-text-tertiary'
                      }`}
                      style={{
                        transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                        background: isOpen ? TEAL : 'transparent',
                        borderWidth: isOpen ? 0 : 1.25,
                        borderStyle: 'solid',
                        borderColor: isOpen ? 'transparent' : 'rgb(var(--color-border-strong))',
                        boxShadow: isOpen
                          ? `0 0 0 4px ${TEAL_RING}`
                          : 'none',
                      }}
                    >
                      <ChevronDown className="h-4 w-4" strokeWidth={2.25} />
                    </span>
                  </button>
                  <div
                    id={`faq-panel-${i}`}
                    role="region"
                    aria-labelledby={`faq-button-${i}`}
                    className={`grid overflow-hidden px-3 transition-all duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] sm:px-4 ${
                      isOpen
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="min-h-0">
                      <p
                        className="max-w-[62ch] pb-6 pe-2 pt-1 text-text-secondary sm:pe-10"
                        style={{
                          fontSize: 'clamp(0.9375rem, 0.9rem + 0.15vw, 1.0625rem)',
                          lineHeight: 1.6,
                          textWrap: 'pretty',
                        }}
                      >
                        {item.a}
                      </p>
                    </div>
                  </div>
                </RevealItem>
              );
            })}
          </ul>
        </RevealItem>
      </div>
    </RevealSection>
  );
}

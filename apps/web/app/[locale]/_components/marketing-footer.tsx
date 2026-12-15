import { getTranslations } from 'next-intl/server';
import { ArrowUpRight, ChevronDown, ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Logo } from './logo';

/*
 * MarketingFooter — Apple-inspired, full-bleed, three-zone layout.
 *
 *   ┌───────────────────────────────────────────────────────────┐
 *   │  TOP   Brand statement (logo + tagline + descriptor)      │
 *   │  MID   4 sitemap columns (mobile: <details> accordion)    │
 *   │  BOT   Copyright · Sources · Socials                      │
 *   │  ─────  wordmark watermark  GLOBALEMPLOI  ─────           │
 *   └───────────────────────────────────────────────────────────┘
 *
 * Visual notes:
 *  - Fade-in top divider (mask-image linear gradient) rather than a hard rule.
 *  - Radial gradient wash from top-center in the brand blue at ~3–5% opacity —
 *    Apple-style ambient tint, invisible until you look for it.
 *  - Wordmark watermark at the bottom in giant tight-tracked type, ~4% opacity.
 *  - Rounded-full social pill; borders always `black/[0.06]` (light) /
 *    `white/[0.08]` (dark) to match the marketing nav.
 *  - Mobile uses <details>/<summary> so the accordion is zero-JS and works in
 *    a Server Component. On sm+ the accordion collapses into the standard
 *    grid layout (details forced open + summary hidden).
 *
 * Legal / compliance: this footer does not itself carry the RemoteOK dofollow
 * attribution — that lives on each job card's "Voir l'offre" link. Sources
 * are named here for user trust and preserved as bare text.
 */

type FooterLink = { label: string; href: string };
type FooterColumn = { title: string; links: FooterLink[] };

const SOURCES = ['Remotive', 'RemoteOK', 'Himalayas', 'Jobicy', 'Arbeitnow', 'ATS'];

/** Renders a single sitemap column body. Shared between mobile <details> and desktop grid.
 *  Each row is a pill-shaped clickable target: full-width tappable row, subtle hover
 *  background, animated affordance icon on the right (chevron for internal, up-right
 *  arrow for external / mail). Meets 44px tap target on mobile. */
function ColumnLinks({ links }: { links: FooterLink[] }) {
  return (
    <ul className="mt-4 -mx-2 flex flex-col gap-0.5">
      {links.map((link) => {
        const isMail = link.href.startsWith('mailto:');
        const isExternal = link.href.startsWith('http://') || link.href.startsWith('https://');
        const isInternal = !isMail && !isExternal && link.href.startsWith('/');
        const Icon = isMail || isExternal ? ArrowUpRight : ChevronRight;
        // Full-width pill: left-aligned label, right-aligned affordance icon that
        // slides in on hover. Background darkens subtly. The whole row is the
        // click target — no need to hunt for the underline.
        const className =
          'group/link flex min-h-tap w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-[14px] font-medium leading-tight ' +
          'text-text/85 transition-[background-color,color,transform] duration-150 ease-out ' +
          'hover:bg-black/[0.04] hover:text-text active:bg-black/[0.06] ' +
          'dark:text-white/85 dark:hover:bg-white/[0.06] dark:active:bg-white/[0.08] ' +
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-black';
        // ChevronRight is direction-sensitive — flip in RTL. ArrowUpRight is a
        // "leave this site" glyph and reads unambiguously in both directions.
        const iconClassName =
          'h-4 w-4 shrink-0 text-text-tertiary transition-all duration-150 ease-out ' +
          'opacity-60 -translate-x-0.5 group-hover/link:opacity-100 group-hover/link:translate-x-0 group-hover/link:text-primary-500 ' +
          'group-focus-visible/link:opacity-100 group-focus-visible/link:translate-x-0 group-focus-visible/link:text-primary-500 ' +
          (Icon === ChevronRight ? 'rtl:-scale-x-100 ' : '');
        return (
          <li key={`${link.label}-${link.href}`}>
            {isInternal ? (
              <Link href={link.href} className={className}>
                <span className="truncate">{link.label}</span>
                <Icon aria-hidden="true" className={iconClassName} />
              </Link>
            ) : (
              <a
                href={link.href}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                className={className}
              >
                <span className="truncate">{link.label}</span>
                <Icon aria-hidden="true" className={iconClassName} />
              </a>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export async function MarketingFooter() {
  const t = await getTranslations('marketing.footer');

  const COLUMNS: FooterColumn[] = [
    {
      title: t('columns.product.title'),
      links: [
        { label: t('columns.product.links.exploreJobs'), href: '/#en-direct' },
        { label: t('columns.product.links.marketNumbers'), href: '/#chiffres' },
        { label: t('columns.product.links.emailAlerts'), href: '/signup' },
        { label: t('columns.product.links.createAccount'), href: '/signup' },
      ],
    },
    {
      title: t('columns.resources.title'),
      links: [
        { label: t('columns.resources.links.faq'), href: '/#faq' },
        { label: t('columns.resources.links.aggregatedSources'), href: '/#chiffres' },
      ],
    },
    {
      title: t('columns.company.title'),
      links: [
        { label: t('columns.company.links.about'), href: '/a-propos' },
        { label: t('columns.company.links.contact'), href: 'mailto:contact@globalemploi.com' },
      ],
    },
    {
      title: t('columns.legal.title'),
      links: [
        { label: t('columns.legal.links.terms'), href: '/a-propos?tab=cgu' },
        { label: t('columns.legal.links.privacy'), href: '/a-propos?tab=confidentialite' },
        { label: t('columns.legal.links.mentions'), href: '/a-propos?tab=mentions-legales' },
      ],
    },
  ];

  return (
    <footer
      className="relative isolate overflow-hidden bg-white dark:bg-black"
      style={{
        // pb accounts for safe-area on iOS notched devices. Kept inline so
        // Tailwind's arbitrary-value tokenizer never has to see env().
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {/* Fade-in top divider (gradient border, brighter at center) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(0,0,0,0.12) 25%, rgba(0,0,0,0.12) 75%, transparent 100%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 hidden h-px dark:block"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.14) 25%, rgba(255,255,255,0.14) 75%, transparent 100%)',
        }}
      />

      {/* Ambient radial tint in brand blue — invisible-until-noticed */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-60 dark:opacity-40"
        style={{
          background:
            'radial-gradient(60% 60% at 50% 0%, rgb(var(--color-primary-500) / 0.06) 0%, transparent 70%)',
        }}
      />

      <div className="relative mx-auto max-w-7xl px-6 pt-14 sm:px-8 sm:pt-16 lg:pt-20">
        {/* ── TOP ZONE ─────────────────────────────────────────── */}
        <div className="max-w-2xl">
          <div className="flex items-center">
            <Logo variant="dark" />
          </div>
          <h2 className="mt-6 text-pretty text-[28px] font-semibold leading-[1.15] tracking-[-0.02em] text-text sm:text-[32px]">
            {t('heading')}
          </h2>
          <p className="mt-4 max-w-xl text-pretty text-[15px] leading-relaxed text-text-secondary">
            {t('description')}
          </p>
        </div>

        {/* ── DIVIDER ────────────────────────────────────────── */}
        <div className="mt-12 h-px w-full bg-black/[0.06] sm:mt-14 dark:bg-white/[0.08]" />

        {/* ── MIDDLE ZONE (sitemap) ─────────────────────────── */}
        {/*
         * Mobile: <details> per column so users see labels and expand what
         * they need — zero-JS accordion. sm+: forced open + summary hidden,
         * revealing a 2- or 4-column grid.
         */}
        <div className="mt-10 grid grid-cols-1 gap-2 sm:mt-14 sm:grid-cols-2 sm:gap-x-10 sm:gap-y-12 lg:grid-cols-4">
          {COLUMNS.map((col) => (
            <details
              key={col.title}
              className="group border-b border-black/[0.06] py-1 open:pb-3 sm:border-none sm:py-0 sm:open:pb-0 dark:border-white/[0.08]"
              // Force-open on sm+ via CSS so the accordion collapses to a normal grid.
              // We do this via a class hack: the [open] attribute defaults to closed on
              // mobile; the sm:open:pb-0 utility + a CSS override below keep it open.
            >
              <summary
                className={
                  // Simple always-visible pill — centered label + trailing arrow.
                  'flex min-h-tap cursor-pointer list-none items-center justify-center gap-1.5 rounded-full px-4 py-2 ' +
                  'bg-black/[0.05] dark:bg-white/[0.06] ' +
                  'text-[13px] font-semibold text-text ' +
                  'transition-colors duration-150 ease-out ' +
                  'hover:bg-black/[0.08] active:bg-black/[0.10] ' +
                  'dark:hover:bg-white/[0.10] dark:active:bg-white/[0.12] ' +
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 ' +
                  '[&::-webkit-details-marker]:hidden'
                }
              >
                <span>{col.title}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="h-3.5 w-3.5 shrink-0 text-text-secondary transition-transform duration-200 group-open:-rotate-180"
                />
              </summary>
              <ColumnLinks links={col.links} />
            </details>
          ))}
        </div>

        {/* Force <details> open on sm+ regardless of user toggle. Details' UA
            style is `display: list-item` on the summary + content flow on the
            details; we override open-state on the container by revealing the
            content unconditionally. */}
        <style>{`
          @media (min-width: 640px) {
            footer details > *:not(summary) { display: revert; }
            footer details:not([open]) > ul { display: block; }
          }
        `}</style>

        {/* ── BOTTOM ZONE ────────────────────────────────────── */}
        <div className="mt-14 border-t border-black/[0.06] pt-8 sm:mt-16 dark:border-white/[0.08]">
          <div className="min-w-0 space-y-2">
            <p className="text-[12px] text-text-tertiary">
              {t('copyright')}
            </p>
            <p className="text-[12px] leading-relaxed text-text-tertiary">
              <span className="text-text-secondary">{t('sourcesLabel')}</span>{' '}
              {SOURCES.map((s, i) => (
                <span key={s}>
                  {s}
                  {i < SOURCES.length - 1 ? <span aria-hidden="true"> · </span> : null}
                </span>
              ))}
            </p>
          </div>
        </div>

        {/* ── WATERMARK ──────────────────────────────────────── */}
        {/*
         * Stripe-style giant wordmark. Uses text-transparent + bg-clip-text
         * with a fading vertical gradient so the type dissolves toward the
         * bottom instead of sitting as a flat block. Two stacked spans give
         * us light-mode alpha and dark-mode alpha without extra JS.
         */}
        <div
          aria-hidden="true"
          className="pointer-events-none relative mt-10 select-none overflow-hidden sm:mt-12"
          style={{ height: 'clamp(56px, 12vw, 180px)' }}
        >
          <span
            className="absolute inset-x-0 top-0 block whitespace-nowrap bg-clip-text text-center text-transparent dark:hidden"
            style={{
              fontSize: 'clamp(72px, 18vw, 260px)',
              lineHeight: 0.9,
              fontWeight: 800,
              letterSpacing: '-0.06em',
              backgroundImage:
                'linear-gradient(180deg, rgb(0 0 0 / 0.06) 0%, rgb(0 0 0 / 0.02) 55%, rgb(0 0 0 / 0) 100%)',
            }}
          >
            GlobalEmploi
          </span>
          <span
            className="absolute inset-x-0 top-0 hidden whitespace-nowrap bg-clip-text text-center text-transparent dark:block"
            style={{
              fontSize: 'clamp(72px, 18vw, 260px)',
              lineHeight: 0.9,
              fontWeight: 800,
              letterSpacing: '-0.06em',
              backgroundImage:
                'linear-gradient(180deg, rgb(255 255 255 / 0.09) 0%, rgb(255 255 255 / 0.03) 55%, rgb(255 255 255 / 0) 100%)',
            }}
          >
            GlobalEmploi
          </span>
        </div>
      </div>
    </footer>
  );
}

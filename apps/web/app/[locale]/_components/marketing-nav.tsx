'use client';

import { useTranslations } from 'next-intl';
import { Menu, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@jobmarket/ui';
import { Link } from '@/i18n/navigation';
import { Logo } from './logo';
import { LanguageSwitcher } from './language-switcher';

/*
 * MarketingNav — Apple-style floating capsule.
 *
 * The nav is a rounded pill floating inside the page (not touching edges),
 * frosted-glass, sticky at top with a small vertical offset. Height is
 * tight (44px on mobile, 52px on desktop). A subtle border + shadow give
 * it presence; both intensify slightly on scroll past the first ~12 px.
 *
 * Mobile: shows brand + hamburger. Tapping opens a full-viewport glass
 * overlay covering the whole page — heavy backdrop-blur so the page
 * behind reads as a soft, colorful blur rather than a black scrim.
 */

const NAV_LINKS: Array<{ href: string; labelKey: 'live' | 'numbers' | 'faq' }> = [
  { href: '/#en-direct', labelKey: 'live' },
  { href: '/#chiffres',  labelKey: 'numbers' },
  { href: '/#faq',       labelKey: 'faq' },
];

export function MarketingNav() {
  const t = useTranslations('marketing.nav');
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  // Two-phase visibility for enter/exit animation: `mounted` controls whether
  // the overlay is in the DOM at all, `visible` drives the tween.
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  // Scroll-past-the-top detection via IntersectionObserver on a zero-height
  // sentinel placed at the very top of the document. Fires exactly twice per
  // crossing (in + out) and does zero per-frame work while scrolling —
  // the previous `window.scroll` listener ran on every scroll delta.
  useEffect(() => {
    const sentinel = document.createElement('div');
    sentinel.setAttribute('aria-hidden', 'true');
    // Place it 12px tall at the top so crossing it maps exactly to
    // "scrolled past 12px", the old threshold.
    sentinel.style.cssText =
      'position:absolute;top:0;left:0;width:1px;height:12px;pointer-events:none;';
    document.body.prepend(sentinel);
    const io = new IntersectionObserver(
      ([entry]) => setScrolled(entry ? !entry.isIntersecting : false),
      { threshold: 0 },
    );
    io.observe(sentinel);
    return () => {
      io.disconnect();
      sentinel.remove();
    };
  }, []);

  // Track prefers-reduced-motion so we can skip the enter/exit tween.
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Body scroll lock while the overlay is open (mounted). Cleanup on unmount.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const previous = document.body.style.overflow;
    if (mounted) document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [mounted]);

  // ESC to close while open.
  useEffect(() => {
    if (!mounted) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mounted]);

  // Drive the two-phase mount/visible cycle from `open`.
  useEffect(() => {
    if (open) {
      // Mount asynchronously to avoid a cascading render inside the effect.
      void Promise.resolve().then(() => setMounted(true));
      if (reducedMotion) {
        void Promise.resolve().then(() => setVisible(true));
        return;
      }
      // Next frame → apply the "visible" state so the tween runs.
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    // Closing: hide first, unmount after the tween finishes.
    void Promise.resolve().then(() => setVisible(false));
    if (reducedMotion) {
      void Promise.resolve().then(() => setMounted(false));
      return;
    }
    const timeoutId = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(timeoutId);
  }, [open, reducedMotion]);

  // Focus the close button once the overlay is on-screen.
  useEffect(() => {
    if (mounted && visible) {
      closeButtonRef.current?.focus();
    }
  }, [mounted, visible]);

  return (
    <div className="sticky top-3 z-40 px-3 pt-2 sm:top-5 sm:px-6 sm:pt-3">
      <header
        className={cn(
          'mx-auto flex max-w-[1240px] items-center justify-between gap-4',
          'rounded-full',
          // ── Glassmorphism, Apple/macOS-style ─────────────────────────────
          // More transparent base tint so the blur behind reads clearly as
          // glass rather than as a translucent panel. `supports-` variants
          // drop the fill further when backdrop-filter is available.
          'bg-white/35 dark:bg-black/25',
          'supports-[backdrop-filter]:bg-white/25 supports-[backdrop-filter]:dark:bg-black/20',
          // Blur cost is quadratic in radius; 48px + saturate(200%) was the
          // single biggest per-frame cost while scrolling on low-end GPUs
          // (mobile phones + older MacBooks). 20px + saturate(140%) reads
          // as the same glass surface visually but is ~5× cheaper to repaint.
          // Tailwind class first, explicit rule (with -webkit- fallback)
          // wins on Safari.
          'backdrop-blur-xl backdrop-saturate-150',
          '[backdrop-filter:blur(20px)_saturate(140%)] [-webkit-backdrop-filter:blur(20px)_saturate(140%)]',
          // Slightly stronger edge + a brighter inner top "specular"
          // highlight — this pair is what really sells the glass surface.
          'border border-black/[0.08] dark:border-white/[0.12]',
          'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.7),0_8px_24px_-12px_rgba(0,0,0,0.10)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.16),0_8px_24px_-12px_rgba(0,0,0,0.45)]',
          'ring-1 transition-[background-color,box-shadow,ring-color,border-color] duration-200 ease-out',
          scrolled
            ? 'ring-black/[0.12] dark:ring-white/[0.12] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.75),0_14px_44px_-10px_rgba(0,0,0,0.24)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.18),0_14px_44px_-10px_rgba(0,0,0,0.6)]'
            : 'ring-black/[0.06] dark:ring-white/[0.07]',
          // Bigger + wider than before: h-14 mobile, h-16 desktop
          'h-14 px-3 pe-3.5 sm:h-16 sm:px-4 sm:pe-5',
        )}
        style={{
          // Diagonal inner highlight to sell the glass surface (soft light
          // pooling at top-left, fading toward transparent bottom-right).
          backgroundImage:
            'linear-gradient(135deg, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0.06) 45%, rgba(255,255,255,0) 100%)',
        }}
      >
        <Link
          href="/"
          aria-label={t('brandAriaLabel')}
          className="inline-flex h-10 shrink-0 items-center rounded-full ps-0.5 pe-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
        >
          <Logo variant="dark" />
        </Link>

        <nav aria-label={t('primaryNavAriaLabel')} className="hidden justify-center md:flex">
          <ul className="flex items-center gap-0.5">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a
                  href={link.href}
                  className="inline-flex h-9 items-center rounded-full px-4 text-[14px] font-medium text-text-secondary transition-colors hover:bg-black/[0.05] hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 dark:hover:bg-white/[0.06]"
                >
                  {t(`links.${link.labelKey}`)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/login"
            className="hidden h-9 items-center rounded-full px-4 text-[14px] font-medium text-text-secondary transition-colors hover:bg-black/[0.05] hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 dark:hover:bg-white/[0.06] sm:inline-flex"
          >
            {t('login')}
          </Link>
          <Link
            href="/signup"
            className="hidden h-9 items-center rounded-full bg-neutral-950 px-4 text-[14px] font-semibold text-white transition-colors hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 sm:inline-flex"
          >
            {t('signup')}
          </Link>
          <span className="hidden sm:inline-flex">
            <LanguageSwitcher />
          </span>
          <button
            type="button"
            aria-label={open ? t('closeMenu') : t('openMenu')}
            aria-expanded={open}
            aria-controls="mobile-marketing-menu"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-text transition-colors hover:bg-black/[0.06] dark:hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 md:hidden"
          >
            {open ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {/* Mobile full-viewport glass overlay */}
      {mounted && (
        <div
          id="mobile-marketing-menu"
          role="dialog"
          aria-modal="true"
          aria-label={t('mobileMenuAriaLabel')}
          className={cn(
            'fixed inset-0 z-50 md:hidden',
            // Same glass recipe as the sticky pill: transparent tint + heavy
            // blur so the page underneath reads as a colorful frost.
            'bg-white/70 dark:bg-black/60',
            'supports-[backdrop-filter]:bg-white/50 supports-[backdrop-filter]:dark:bg-black/40',
            // 20px is plenty for a full-screen frost that only animates in/out
            // once — anything higher is wasted GPU on the open tween.
            'backdrop-blur-xl backdrop-saturate-150',
            '[backdrop-filter:blur(20px)_saturate(140%)] [-webkit-backdrop-filter:blur(20px)_saturate(140%)]',
            'transition-[opacity,transform] duration-[240ms] ease-out',
            'motion-reduce:transition-none',
            visible ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.98]',
          )}
          style={{
            // Faint diagonal specular highlight so the overlay reads as a
            // sheet of glass, not just a blurred plate.
            backgroundImage:
              'linear-gradient(135deg, rgba(255,255,255,0.30) 0%, rgba(255,255,255,0.04) 40%, rgba(255,255,255,0) 100%)',
          }}
        >
          <div
            className="flex h-full w-full flex-col px-4 pt-3"
            style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 1rem)' }}
          >
            {/* Top row: logo + close button */}
            <div className="flex items-center justify-between">
              <Link
                href="/"
                aria-label={t('brandAriaLabel')}
                onClick={() => setOpen(false)}
                className="inline-flex h-11 items-center rounded-full px-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40"
              >
                <Logo variant="dark" />
              </Link>
              <button
                ref={closeButtonRef}
                type="button"
                aria-label={t('closeMenu')}
                onClick={() => setOpen(false)}
                className={cn(
                  'inline-flex h-11 w-11 items-center justify-center rounded-full text-text',
                  'border border-black/[0.08] dark:border-white/[0.14]',
                  'bg-white/40 dark:bg-white/10',
                  'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.6)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.14)]',
                  'transition-colors hover:bg-white/60 dark:hover:bg-white/15',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                )}
              >
                <X aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>

            {/* Link list */}
            <nav
              aria-label={t('mobileNavAriaLabel')}
              className="mt-8 flex-1"
            >
              <ul className="divide-y divide-black/[0.08] dark:divide-white/[0.10]">
                {NAV_LINKS.map((link) => (
                  <li key={link.href}>
                    <a
                      href={link.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'flex min-h-14 items-center px-6 py-4 text-[20px] font-medium',
                        'text-text',
                        'transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]',
                        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                      )}
                    >
                      {t(`links.${link.labelKey}`)}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            {/* Bottom auth CTAs, stacked full-width */}
            <div className="mt-6 flex flex-col gap-3 px-2">
              <div className="flex justify-center py-1">
                <LanguageSwitcher variant="full" />
              </div>
              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className={cn(
                  'inline-flex h-12 w-full items-center justify-center rounded-full',
                  'border border-black/[0.10] dark:border-white/[0.16]',
                  'bg-white/50 dark:bg-white/10',
                  'text-[15px] font-semibold text-text',
                  'shadow-[inset_0_1px_0_0_rgba(255,255,255,0.55)] dark:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.12)]',
                  'transition-colors hover:bg-white/70 dark:hover:bg-white/15',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
                )}
              >
                {t('login')}
              </Link>
              <Link
                href="/signup"
                onClick={() => setOpen(false)}
                className={cn(
                  'inline-flex h-12 w-full items-center justify-center rounded-full',
                  'bg-neutral-950 text-[15px] font-semibold text-white',
                  'transition-colors hover:bg-neutral-800',
                  'dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50',
                )}
              >
                {t('signup')}
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

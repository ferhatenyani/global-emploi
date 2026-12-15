'use client';

import { useEffect } from 'react';
import { usePathname } from '@/i18n/navigation';
import { useLowEndDevice } from './landing/use-low-end-device';

/*
 * SmoothScrollProvider — dynamically loads Lenis only when the device can
 * afford it. Low-end / reduced-motion / saveData users get native browser
 * scroll (already GPU-accelerated on every platform), which is the fastest
 * possible path for them.
 *
 * Lenis is imported inside useEffect so the ~15 KB gz never lands in the
 * initial bundle. On a low-end device the import never even fires.
 *
 * Scope: Lenis hijacks window-level wheel events and animates page scroll,
 * which bypasses any nested `overflow-y: auto` container (the /jobs filter
 * sidebar and Drawer were both eaten alive by this — arrow keys worked,
 * wheel/trackpad didn't). It's a marketing-polish touch, so we only mount
 * it on the marketing pages (landing + about). Every other route — auth,
 * (app)/*, onboarding — gets native scroll so nested scroll surfaces work.
 *
 * Anchor links (#en-direct, #chiffres, #faq) keep working because Lenis
 * intercepts window.scrollTo internally — we don't wire scrollTo anywhere.
 */

const MARKETING_PATHS = new Set<string>(['/', '/a-propos']);

export function SmoothScrollProvider() {
  const { isLowEnd } = useLowEndDevice();
  const pathname = usePathname();

  useEffect(() => {
    if (isLowEnd) return;
    if (!MARKETING_PATHS.has(pathname)) return;
    let lenis: { destroy: () => void; raf: (t: number) => void } | null = null;
    let rafId = 0;
    let disposed = false;

    (async () => {
      try {
        const mod = await import('lenis');
        if (disposed) return;
        // Lenis v1 default export is the class.
        const Lenis = mod.default;
        lenis = new Lenis({
          // Duration in seconds — 1.0 is the well-known Lenis sweet spot.
          // Below 0.8 feels twitchy on trackpads; above 1.4 feels laggy.
          duration: 1.0,
          // Standard "easeOutExpo"-ish curve, matches Apple's easing feel.
          easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          // Wheel multiplier just above 1 so mice keep their expected feel
          // (a tick of the wheel ≈ ~100 px).
          wheelMultiplier: 1.0,
          // Touch: DISABLE Lenis on touch. iOS Safari's momentum scroll is
          // already best-in-class and Lenis interferes with pull-to-refresh
          // and scroll-into-view on iOS keyboards.
          smoothWheel: true,
        }) as unknown as { destroy: () => void; raf: (t: number) => void };
        const raf = (time: number) => {
          if (!lenis) return;
          lenis.raf(time);
          rafId = requestAnimationFrame(raf);
        };
        rafId = requestAnimationFrame(raf);
      } catch {
        // Lenis missing (dev, install not run) — silently fall back to native.
      }
    })();

    return () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (lenis) lenis.destroy();
    };
  }, [isLowEnd, pathname]);

  return null;
}

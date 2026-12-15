'use client';
/**
 * ThemeProvider — dark/light color mode only. Palette variants and the
 * runtime switcher were removed (single fixed brand palette: primary blue,
 * secondary green, accent amber). Dark mode follows the OS preference; the
 * pre-hydration script in app/layout.tsx applies the `dark` class before
 * paint to avoid a flash of the wrong mode.
 */
import { useEffect, type ReactNode } from 'react';

const MODE_STORAGE_KEY = 'jm:color-mode';

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function applyMode(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Keep the DOM class in sync with the OS preference as it changes at runtime
  // (e.g. macOS auto-switch). The pre-hydration script already applied it on
  // first paint; this handles the live update case. No React state needed —
  // this only mutates the DOM (an external system), which is the intended
  // useEffect pattern.
  useEffect(() => {
    applyMode(systemPrefersDark());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => {
      applyMode(e.matches);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return <>{children}</>;
}

// The pre-paint anti-flash logic lives in apps/web/public/theme-hydration.js
// (loaded as a static <script async src> from the layout — React 19 hoists
// it as a Resource, avoiding the inline-script warning). If MODE_STORAGE_KEY
// above ever changes, mirror the new value in that file.

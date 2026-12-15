'use client';
/**
 * Tiny context to let the job detail page hide the mobile bottom-nav
 * (so the sticky [Save] [Apply] action bar can take its place).
 * Any (app) page that opts in via `useHideMobileBottomNav()` will
 * cause the layout's <MobileBottomNav> to render `hidden`.
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

interface ChromeState {
  hideMobileBottomNav: boolean;
  setHideMobileBottomNav: (v: boolean) => void;
}

const ChromeContext = createContext<ChromeState | null>(null);

export function LayoutChromeProvider({ children }: { children: ReactNode }) {
  const [hide, setHide] = useState(false);

  const value = useMemo<ChromeState>(
    () => ({ hideMobileBottomNav: hide, setHideMobileBottomNav: setHide }),
    [hide],
  );

  return <ChromeContext.Provider value={value}>{children}</ChromeContext.Provider>;
}

export function useLayoutChrome(): ChromeState {
  const ctx = useContext(ChromeContext);
  if (!ctx) {
    // Safe default for pages that don't render inside the provider yet.
    return { hideMobileBottomNav: false, setHideMobileBottomNav: () => {} };
  }
  return ctx;
}

/**
 * Mount this in a page to hide the global bottom-nav while that page is
 * visible. Unmounts restore the nav.
 */
export function useHideMobileBottomNav(hide: boolean = true): void {
  const { setHideMobileBottomNav } = useLayoutChrome();
  useEffect(() => {
    setHideMobileBottomNav(hide);
    return () => setHideMobileBottomNav(false);
  }, [hide, setHideMobileBottomNav]);
}

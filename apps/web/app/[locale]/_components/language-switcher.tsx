'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { cn } from '@jobmarket/ui';
import { usePathname, useRouter } from '@/i18n/navigation';
import { routing, type Locale } from '@/i18n/routing';

type Variant = 'compact' | 'full';

/**
 * Standalone language dropdown for the marketing nav (and other spots not
 * already inside a DropdownMenu). Renders a styled trigger + custom popover
 * so the visual matches the rest of the app chrome.
 *
 * For use INSIDE an existing DropdownMenu (e.g. the app chrome's user menu),
 * render <LanguageSwitcherMenuItems /> instead — a nested popover inside a
 * popover is closed by the parent's outside-click handler the moment the
 * user tries to interact with it.
 */
export function LanguageSwitcher({ variant = 'compact' }: { variant?: Variant }) {
  const t = useTranslations('common.languageSwitcher');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      const el = wrapperRef.current;
      if (el && !el.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Close on Escape.
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  function select(next: Locale) {
    setOpen(false);
    if (next === locale) return;
    startTransition(() => {
      router.replace(pathname, { locale: next });
    });
  }

  return (
    <div ref={wrapperRef} className="relative inline-flex">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={t('srLabel')}
        onClick={() => setOpen((v) => !v)}
        disabled={isPending}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full',
          'h-9 px-3 text-[13px] font-medium text-text-secondary',
          'border border-transparent transition-colors duration-fast',
          'hover:bg-black/[0.05] hover:text-text',
          'dark:hover:bg-white/[0.08]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40',
          'disabled:opacity-60 disabled:cursor-not-allowed',
          open && 'bg-black/[0.05] text-text dark:bg-white/[0.08]',
        )}
      >
        <Globe aria-hidden="true" className="h-4 w-4 shrink-0" />
        {variant === 'full' && (
          <span className="hidden sm:inline">{t('label')}</span>
        )}
        <span className="uppercase tabular-nums tracking-wide">{locale}</span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'h-3.5 w-3.5 shrink-0 text-text-tertiary transition-transform duration-fast',
            open && 'rotate-180',
          )}
        />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          className={cn(
            'absolute end-0 top-full z-popover mt-2 min-w-[10rem]',
            'overflow-hidden rounded-xl border border-border bg-surface-elevated',
            'p-1 shadow-lg animate-scale-in origin-top',
          )}
        >
          {routing.locales.map((l) => {
            const active = l === locale;
            return (
              <button
                key={l}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => select(l)}
                className={cn(
                  'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-sm',
                  'transition-colors duration-fast',
                  'hover:bg-primary-500/10',
                  'focus-visible:outline-none focus-visible:bg-primary-500/10',
                  active ? 'text-text font-medium' : 'text-text-secondary',
                )}
              >
                <span className="w-6 shrink-0 text-[11px] uppercase tracking-wide text-text-tertiary tabular-nums">
                  {l}
                </span>
                <span className="flex-1 truncate">{t(l)}</span>
                {active && <Check aria-hidden="true" className="h-4 w-4 text-primary-500" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Menu-item form: three <button role="menuitem"> rows to be rendered directly
 * inside an existing DropdownMenu. No nested popover, so the parent menu's
 * click-outside handler doesn't fight it. Selection triggers navigation and
 * closes the parent menu naturally (parent uses onClick-to-close).
 *
 * Usage:
 *   <DropdownMenuLabel>{t('label')}</DropdownMenuLabel>
 *   <LanguageSwitcherMenuItems />
 */
export function LanguageSwitcherMenuItems() {
  const t = useTranslations('common.languageSwitcher');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  function select(next: Locale) {
    if (next === locale) return;
    startTransition(() => {
      router.replace(pathname, { locale: next });
    });
  }

  return (
    <>
      {routing.locales.map((l) => {
        const active = l === locale;
        return (
          <button
            key={l}
            type="button"
            role="menuitemradio"
            aria-checked={active}
            disabled={isPending}
            onClick={(e) => {
              e.stopPropagation();
              select(l);
            }}
            className={cn(
              'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-sm',
              'transition-colors duration-fast',
              'hover:bg-primary-500/10',
              'focus-visible:outline-none focus-visible:bg-primary-500/10',
              'disabled:cursor-not-allowed disabled:opacity-50',
              active ? 'text-text font-medium' : 'text-text-secondary',
            )}
          >
            <Globe
              aria-hidden="true"
              className={cn('h-4 w-4 shrink-0', active ? 'text-primary-500' : 'text-text-tertiary')}
            />
            <span className="w-6 shrink-0 text-[11px] uppercase tracking-wide text-text-tertiary tabular-nums">
              {l}
            </span>
            <span className="flex-1 truncate">{t(l)}</span>
            {active && <Check aria-hidden="true" className="h-4 w-4 text-primary-500" />}
          </button>
        );
      })}
    </>
  );
}

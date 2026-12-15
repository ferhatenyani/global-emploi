'use client';

import { ChevronDown } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '@jobmarket/ui';

export interface FaqItemProps {
  question: string;
  children: ReactNode;
  /** When true, the item starts opened on mount. */
  defaultOpen?: boolean;
}

/**
 * Accessible disclosure item — styled `<details>` would be the easy route,
 * but Safari still struggles to animate `details[open]` content height, so
 * we use a controlled button + region pattern with CSS grid for a smooth
 * open/close. Honors reduced-motion via the global stylesheet rule.
 */
export function FaqItem({ question, children, defaultOpen = false }: FaqItemProps) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div
      className={cn(
        'group rounded-2xl border border-border bg-surface',
        'transition-[border-color,box-shadow] duration-base ease-standard',
        open && 'border-primary-200 shadow-sm dark:border-primary-500/30',
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          'flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-5 text-left',
          'min-h-tap',
          'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
        )}
      >
        <span className="text-base font-semibold tracking-tight text-text sm:text-[17px]">
          {question}
        </span>
        <span
          aria-hidden="true"
          className={cn(
            'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-secondary',
            'transition-transform duration-base ease-standard',
            open && 'rotate-180 bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300',
          )}
        >
          <ChevronDown className="h-4 w-4" />
        </span>
      </button>

      <div
        className={cn(
          'grid overflow-hidden px-5 transition-[grid-template-rows,opacity,padding] duration-base ease-standard',
          open ? 'grid-rows-[1fr] pb-5 opacity-100' : 'grid-rows-[0fr] opacity-0',
        )}
      >
        <div className="min-h-0">
          <p className="text-pretty text-sm leading-relaxed text-text-secondary sm:text-[15px]">
            {children}
          </p>
        </div>
      </div>
    </div>
  );
}

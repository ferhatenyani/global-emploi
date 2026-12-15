'use client';
import { cloneElement, isValidElement, useId, useState, type ReactElement, type ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface TooltipProps {
  content: ReactNode;
  children: ReactElement;
  side?: 'top' | 'bottom' | 'left' | 'right';
  delayMs?: number;
  className?: string;
  /** Disables the tooltip entirely (useful for conditional hints). */
  disabled?: boolean;
}

// Tooltips are intentionally minimal: a tip belongs as a hint, never as the
// only carrier of meaning. Touch users don't get hover, so we also show on focus.
export function Tooltip({ content, children, side = 'top', delayMs = 200, className, disabled }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tipId = useId();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const show = () => {
    if (disabled) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => setOpen(true), delayMs);
  };
  const hide = () => {
    if (timer) clearTimeout(timer);
    setOpen(false);
  };

  if (!isValidElement(children)) return children;

  const trigger = cloneElement(children as ReactElement<Record<string, unknown>>, {
    onMouseEnter: show,
    onMouseLeave: hide,
    onFocus: show,
    onBlur: hide,
    'aria-describedby': open ? tipId : undefined,
  });

  const positions: Record<NonNullable<TooltipProps['side']>, string> = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
    left: 'right-full top-1/2 -translate-y-1/2 mr-2',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  };

  return (
    <span className="relative inline-flex">
      {trigger}
      {open && !disabled ? (
        <span
          id={tipId}
          role="tooltip"
          className={cn(
            'pointer-events-none absolute z-tooltip whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium',
            'bg-text text-text-inverse shadow-md',
            'animate-fade-in',
            positions[side],
            className,
          )}
        >
          {content}
        </span>
      ) : null}
    </span>
  );
}

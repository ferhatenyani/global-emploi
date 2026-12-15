'use client';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Portal } from '../lib/portal';
import { useFocusTrap } from '../lib/use-focus-trap';
import { useOnEscape } from '../lib/use-on-escape';

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: 'right' | 'left' | 'bottom';
  size?: 'sm' | 'md' | 'lg' | 'full';
  /** Click outside to dismiss. Default true. */
  dismissOnOverlay?: boolean;
  className?: string;
  'aria-label'?: string;
  /** aria-label for the close (X) button. Consumers can pass a translated
   *  string; falls back to French so admin (no i18n) keeps working. */
  closeLabel?: string;
}

const widthMap = {
  sm: 'sm:max-w-xs',
  md: 'sm:max-w-sm',
  lg: 'sm:max-w-md',
  full: 'sm:max-w-xl',
} as const;

export function Drawer({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  side = 'right',
  size = 'md',
  dismissOnOverlay = true,
  className,
  'aria-label': ariaLabel,
  closeLabel = 'Fermer',
}: DrawerProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  useOnEscape(open, onClose);
  useFocusTrap(open, panelRef);

  useEffect(() => {
    if (!open) return;
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = original;
    };
  }, [open]);

  if (!open) return null;

  const panelBase =
    side === 'bottom'
      ? 'inset-x-0 bottom-0 w-full max-h-[92vh] rounded-t-2xl animate-slide-in-bottom'
      : side === 'left'
        ? 'inset-y-0 left-0 h-full w-[min(92vw,420px)] sm:w-full animate-slide-in-right rotate-180-x'
        : 'inset-y-0 right-0 h-full w-[min(92vw,420px)] sm:w-full animate-slide-in-right';

  return (
    <Portal>
      <div className="fixed inset-0 z-drawer">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[var(--overlay)] animate-fade-in"
          onClick={dismissOnOverlay ? onClose : undefined}
        />
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          aria-labelledby={title ? 'drawer-title' : undefined}
          aria-describedby={description ? 'drawer-description' : undefined}
          className={cn(
            'absolute flex flex-col bg-surface text-text shadow-xl',
            side !== 'bottom' && widthMap[size],
            panelBase,
            className,
          )}
        >
          {side === 'bottom' ? (
            <span aria-hidden="true" className="mx-auto mt-2 h-1 w-9 rounded-full bg-border-strong" />
          ) : null}

          {(title || !!description) && (
            <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:pt-5">
              <div className="min-w-0 flex-1">
                {title ? (
                  <h2 id="drawer-title" className="text-lg font-semibold tracking-tight text-text">
                    {title}
                  </h2>
                ) : null}
                {description ? (
                  <p id="drawer-description" className="mt-1 text-sm text-text-secondary">
                    {description}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label={closeLabel}
                onClick={onClose}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-secondary transition-colors hover:bg-border hover:text-text"
              >
                <X aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2 text-sm text-text-secondary">{children}</div>

          {footer ? (
            <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-3 sm:flex-row sm:justify-end">
              {footer}
            </div>
          ) : null}
        </div>
      </div>
    </Portal>
  );
}

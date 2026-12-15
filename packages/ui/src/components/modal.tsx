'use client';
import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Portal } from '../lib/portal';
import { useFocusTrap } from '../lib/use-focus-trap';
import { useOnEscape } from '../lib/use-on-escape';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Hide the visible close button (Esc + scrim still close). */
  hideClose?: boolean;
  /** Click outside the panel to close. */
  dismissOnOverlay?: boolean;
  className?: string;
  'aria-label'?: string;
  /** aria-label for the close (X) button. Falls back to French so admin
   *  (no i18n) keeps working. */
  closeLabel?: string;
}

const sizeMap = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-2xl',
} as const;

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  hideClose,
  dismissOnOverlay = true,
  className,
  'aria-label': ariaLabel,
  closeLabel = 'Fermer',
}: ModalProps) {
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

  return (
    <Portal>
      <div className="fixed inset-0 z-modal flex items-end justify-center p-0 sm:items-center sm:p-4">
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
          aria-labelledby={title ? 'modal-title' : undefined}
          aria-describedby={description ? 'modal-description' : undefined}
          className={cn(
            'relative w-full bg-surface text-text shadow-xl',
            'rounded-t-2xl sm:rounded-2xl',
            'animate-slide-in-bottom sm:animate-scale-in',
            'flex max-h-[90vh] flex-col',
            sizeMap[size],
            className,
          )}
        >
          {/* iOS sheet grabber on mobile */}
          <span aria-hidden="true" className="mx-auto mt-2 h-1 w-9 rounded-full bg-border-strong sm:hidden" />

          {(title || !hideClose) && (
            <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:pt-5">
              <div className="min-w-0 flex-1">
                {title ? (
                  <h2 id="modal-title" className="text-lg font-semibold tracking-tight text-text">
                    {title}
                  </h2>
                ) : null}
                {description ? (
                  <p id="modal-description" className="mt-1 text-sm text-text-secondary">
                    {description}
                  </p>
                ) : null}
              </div>
              {!hideClose ? (
                <button
                  type="button"
                  aria-label={closeLabel}
                  onClick={onClose}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-secondary transition-colors hover:bg-border hover:text-text"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2 text-sm text-text-secondary">{children}</div>

          {footer ? (
            <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-3 sm:flex-row sm:justify-end">
              {footer}
            </div>
          ) : (
            <div className="h-3" />
          )}
        </div>
      </div>
    </Portal>
  );
}

export const Dialog = Modal;

'use client';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { cn } from '../lib/cn';
import { Portal } from '../lib/portal';

export type ToastVariant = 'default' | 'success' | 'warning' | 'error' | 'info';

export interface ToastOptions {
  id?: string;
  title?: ReactNode;
  description?: ReactNode;
  variant?: ToastVariant;
  /** Default 4500ms; set 0 to disable auto-dismiss. */
  durationMs?: number;
  action?: { label: string; onClick: () => void };
}

interface ToastEntry extends Required<Pick<ToastOptions, 'id' | 'variant'>> {
  title?: ReactNode;
  description?: ReactNode;
  action?: ToastOptions['action'];
  durationMs: number;
  createdAt: number;
}

interface ToastApi {
  show: (options: ToastOptions) => string;
  dismiss: (id: string) => void;
  clear: () => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const VARIANT_STYLES: Record<ToastVariant, { icon: ReactNode; cls: string }> = {
  default: {
    icon: <Info aria-hidden="true" className="h-5 w-5 text-text-secondary" />,
    cls: 'border-border bg-surface-elevated',
  },
  success: {
    icon: <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-success-500" />,
    cls: 'border-success-100 bg-surface-elevated dark:border-success-500/30',
  },
  warning: {
    icon: <AlertTriangle aria-hidden="true" className="h-5 w-5 text-warning-500" />,
    cls: 'border-warning-100 bg-surface-elevated dark:border-warning-500/30',
  },
  error: {
    icon: <AlertCircle aria-hidden="true" className="h-5 w-5 text-error-500" />,
    cls: 'border-error-100 bg-surface-elevated dark:border-error-500/30',
  },
  info: {
    icon: <Info aria-hidden="true" className="h-5 w-5 text-info-500" />,
    cls: 'border-info-100 bg-surface-elevated dark:border-info-500/30',
  },
};

let toastCounter = 0;

export interface ToastProviderProps {
  children: ReactNode;
  /** aria-label for the per-toast close (X) button. Falls back to French
   *  for admin (no i18n); web passes a translated string from next-intl. */
  closeLabel?: string;
}

export function ToastProvider({ children, closeLabel = 'Fermer la notification' }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const timeouts = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    setToasts((all) => all.filter((t) => t.id !== id));
    const handle = timeouts.current.get(id);
    if (handle) {
      clearTimeout(handle);
      timeouts.current.delete(id);
    }
  }, []);

  const show = useCallback((opts: ToastOptions): string => {
    toastCounter += 1;
    const id = opts.id ?? `t-${toastCounter}`;
    const entry: ToastEntry = {
      id,
      variant: opts.variant ?? 'default',
      title: opts.title,
      description: opts.description,
      action: opts.action,
      durationMs: opts.durationMs ?? 4500,
      createdAt: Date.now(),
    };
    setToasts((all) => [...all, entry]);
    if (entry.durationMs > 0) {
      const handle = setTimeout(() => dismiss(id), entry.durationMs);
      timeouts.current.set(id, handle);
    }
    return id;
  }, [dismiss]);

  const clear = useCallback(() => {
    timeouts.current.forEach((h) => clearTimeout(h));
    timeouts.current.clear();
    setToasts([]);
  }, []);

  useEffect(() => () => clear(), [clear]);

  const api = useMemo<ToastApi>(() => ({ show, dismiss, clear }), [show, dismiss, clear]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Portal>
        <div
          aria-live="polite"
          aria-atomic="false"
          className={cn(
            'pointer-events-none fixed inset-x-0 top-3 z-toast flex flex-col items-center gap-2 px-3',
            'sm:inset-x-auto sm:right-4 sm:top-4 sm:items-end',
          )}
        >
          {toasts.map((t) => {
            const v = VARIANT_STYLES[t.variant];
            return (
              <div
                key={t.id}
                role="status"
                className={cn(
                  'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border p-3 shadow-lg',
                  'animate-slide-up backdrop-blur-sm',
                  v.cls,
                )}
              >
                <span className="mt-0.5 shrink-0">{v.icon}</span>
                <div className="min-w-0 flex-1">
                  {t.title ? <div className="text-sm font-semibold text-text">{t.title}</div> : null}
                  {t.description ? (
                    <div className="mt-0.5 text-sm text-text-secondary">{t.description}</div>
                  ) : null}
                  {t.action ? (
                    <button
                      type="button"
                      onClick={() => {
                        t.action?.onClick();
                        dismiss(t.id);
                      }}
                      className="mt-2 text-sm font-medium text-primary-600 hover:underline dark:text-primary-400"
                    >
                      {t.action.label}
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(t.id)}
                  aria-label={closeLabel}
                  className="-mr-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-text-tertiary hover:bg-surface-muted hover:text-text"
                >
                  <X aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      </Portal>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside <ToastProvider>');
  }
  return ctx;
}

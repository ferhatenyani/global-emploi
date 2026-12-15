'use client';
import { Clock } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId as useReactId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { cn } from '../lib/cn';
import { useClickOutside } from '../lib/use-click-outside';
import { useControllableState } from '../lib/use-controllable-state';
import { useOnEscape } from '../lib/use-on-escape';

export interface TimePickerProps {
  /** Value in 24-hour "HH:MM" format. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Minute increment in the picker. Defaults to 15. */
  minuteStep?: 1 | 5 | 10 | 15 | 30;
  placeholder?: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  invalid?: boolean;
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);

function pad(n: number): string {
  return n.toString().padStart(2, '0');
}

function parseTime(s: string | undefined): { h: number; m: number } | null {
  if (!s) return null;
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(s);
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(mm) || h < 0 || h > 23 || mm < 0 || mm > 59) {
    return null;
  }
  return { h, m: mm };
}

/**
 * Custom 24-hour time picker — button trigger + popover with two scrollable
 * columns (hours + minutes). Replaces native `<input type="time">` so the
 * UX is identical across iOS/Android/desktop and themes with the rest of the
 * design system.
 */
export const TimePicker = forwardRef<HTMLButtonElement, TimePickerProps>(function TimePicker(
  {
    value,
    defaultValue,
    onValueChange,
    minuteStep = 15,
    placeholder = '--:--',
    size = 'md',
    disabled,
    invalid,
    className,
    id,
    name,
    required,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledBy,
    'aria-describedby': ariaDescribedBy,
  },
  forwardedRef,
) {
  const [internalValue, setInternalValue] = useControllableState<string>({
    value,
    defaultValue: defaultValue ?? '',
    onChange: onValueChange,
  });
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const hourColRef = useRef<HTMLDivElement>(null);
  const minColRef = useRef<HTMLDivElement>(null);
  const popoverId = useReactId();

  useImperativeHandle(forwardedRef, () => buttonRef.current as HTMLButtonElement);
  useClickOutside(wrapperRef, () => setOpen(false), open);
  useOnEscape(open, () => {
    setOpen(false);
    buttonRef.current?.focus();
  });

  const parsed = parseTime(internalValue);
  const minutes = useMemo(() => {
    const out: number[] = [];
    for (let m = 0; m < 60; m += minuteStep) out.push(m);
    return out;
  }, [minuteStep]);

  // Snap selected minute to the nearest valid step for display.
  const displayMin = parsed
    ? minutes.reduce((best, m) => (Math.abs(m - parsed.m) < Math.abs(best - parsed.m) ? m : best), minutes[0]!)
    : null;
  const displayHour = parsed?.h ?? null;

  const setTime = useCallback(
    (h: number, m: number) => {
      setInternalValue(`${pad(h)}:${pad(m)}`);
    },
    [setInternalValue],
  );

  // Scroll the active option into view when the popover opens.
  useEffect(() => {
    if (!open) return;
    const ah = hourColRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    const am = minColRef.current?.querySelector<HTMLElement>('[data-active="true"]');
    ah?.scrollIntoView({ block: 'center' });
    am?.scrollIntoView({ block: 'center' });
  }, [open]);

  const sizeClasses =
    size === 'sm'
      ? 'h-9 px-3 text-sm gap-1.5'
      : size === 'lg'
        ? 'h-12 min-h-tap px-4 text-base gap-2.5'
        : 'h-11 min-h-tap px-3.5 text-base gap-2';

  const onTriggerKeyDown = useCallback((e: KeyboardEvent<HTMLButtonElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setOpen(true);
    }
  }, [open]);

  const display = parsed ? `${pad(parsed.h)}:${pad(parsed.m)}` : '';

  return (
    <div ref={wrapperRef} className={cn('relative w-full', className)}>
      <button
        ref={buttonRef}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          'flex w-full items-center justify-between text-left',
          'bg-surface text-text',
          'border border-border rounded-md',
          'transition-[box-shadow,border-color] duration-fast ease-standard',
          'focus-visible:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/30',
          'disabled:cursor-not-allowed disabled:opacity-60 disabled:bg-surface-muted',
          invalid && 'border-error-500 focus:border-error-500 focus:ring-error-500/30',
          sizeClasses,
        )}
      >
        <span className={cn('tabular-nums truncate', !display && 'text-text-tertiary')}>
          {display || placeholder}
        </span>
        <Clock aria-hidden="true" className="h-4 w-4 shrink-0 text-text-tertiary" />
      </button>

      {name ? (
        <input type="hidden" name={name} value={internalValue} required={required} />
      ) : null}

      {open ? (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Sélecteur d'heure"
          className={cn(
            'absolute z-popover mt-2 w-[min(16rem,calc(100vw-2rem))] overflow-hidden',
            'rounded-xl border border-border bg-surface-elevated shadow-lg',
            'animate-scale-in origin-top',
          )}
        >
          <div className="grid grid-cols-2 gap-px bg-border">
            <TimeColumn
              colRef={hourColRef}
              label="Heures"
              items={HOURS}
              active={displayHour}
              onPick={(h) => setTime(h, displayMin ?? 0)}
            />
            <TimeColumn
              colRef={minColRef}
              label="Minutes"
              items={minutes}
              active={displayMin}
              onPick={(m) => setTime(displayHour ?? 0, m)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
});

interface TimeColumnProps {
  colRef: React.RefObject<HTMLDivElement | null>;
  label: string;
  items: number[];
  active: number | null;
  onPick: (n: number) => void;
}

function TimeColumn({ colRef, label, items, active, onPick }: TimeColumnProps) {
  return (
    <div className="bg-surface-elevated">
      <p className="sticky top-0 z-[1] bg-surface-elevated px-3 py-2 text-[11px] font-medium uppercase tracking-wide text-text-tertiary border-b border-border">
        {label}
      </p>
      <div
        ref={colRef}
        role="listbox"
        aria-label={label}
        className="max-h-56 overflow-y-auto py-1"
      >
        {items.map((n) => {
          const isActive = n === active;
          return (
            <button
              key={n}
              type="button"
              role="option"
              aria-selected={isActive}
              data-active={isActive || undefined}
              onClick={() => onPick(n)}
              className={cn(
                'flex w-full items-center justify-center px-3 py-1.5 text-sm tabular-nums min-h-[36px]',
                'transition-colors duration-fast',
                isActive
                  ? 'bg-primary-500 text-white font-medium'
                  : 'text-text-secondary hover:bg-surface-muted hover:text-text',
              )}
            >
              {pad(n)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

'use client';
import { Check, ChevronDown } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import { cn } from '../lib/cn';
import { useClickOutside } from '../lib/use-click-outside';
import { useControllableState } from '../lib/use-controllable-state';
import { useId } from '../lib/use-id';
import { useOnEscape } from '../lib/use-on-escape';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  size?: 'sm' | 'md' | 'lg';
  invalid?: boolean;
  options: SelectOption[];
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  /**
   * Back-compat with the previous native-select API. Callers do
   * `onChange={(e) => setX(e.target.value)}` — we synthesize a minimal event
   * with `target.value` / `currentTarget.value` so those call sites keep
   * working without changes. Prefer `onValueChange` for new code.
   */
  onChange?: (event: ChangeEvent<HTMLSelectElement>) => void;
  /** Clean value-only callback for new call sites. */
  onValueChange?: (value: string) => void;
  className?: string;
  disabled?: boolean;
  name?: string;
  id?: string;
  required?: boolean;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  'aria-describedby'?: string;
}

/**
 * Custom select — button trigger + popover listbox. Replaces the previous
 * native `<select>` implementation so the dropdown is fully styled in both
 * apps and themes (no OS-level wheel/picker). API is backwards-compatible:
 * the previous `onChange(event)` shape is still supported.
 */
export const Select = forwardRef<HTMLButtonElement, SelectProps>(function Select(
  {
    size = 'md',
    invalid,
    options,
    placeholder = 'Sélectionner',
    value,
    defaultValue,
    onChange,
    onValueChange,
    className,
    disabled,
    name,
    id,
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
    onChange: (v) => onValueChange?.(v),
  });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<number>(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId('select-list');

  useImperativeHandle(forwardedRef, () => buttonRef.current as HTMLButtonElement);

  useClickOutside(wrapperRef, () => setOpen(false), open);
  useOnEscape(open, () => {
    setOpen(false);
    buttonRef.current?.focus();
  });

  const selected = useMemo(
    () => options.find((o) => o.value === internalValue) ?? null,
    [options, internalValue],
  );

  // Right padding matches left: the chevron is rendered inside the button's
  // content flow (not overlapping padding as a native <select> would), so a
  // large pr-* just pushed the chevron away from the edge — visually the
  // trigger looked half-empty on the right. Symmetric padding keeps the
  // chevron flush with the trigger's edge.
  const sizeClasses =
    size === 'sm'
      ? 'h-9 px-3 text-sm'
      : size === 'lg'
        ? 'h-12 min-h-tap px-4 text-base'
        : 'h-11 min-h-tap px-3.5 text-base';

  const choose = useCallback(
    (next: string) => {
      setInternalValue(next);
      setOpen(false);
      buttonRef.current?.focus();
      // Back-compat: synthesize the minimal shape every existing call site
      // reads (`e.target.value` / `e.currentTarget.value`). The cast is the
      // smallest surface that keeps the old API working.
      if (onChange) {
        const fakeTarget = { value: next, name: name ?? '' } as HTMLSelectElement;
        const fakeEvent = {
          target: fakeTarget,
          currentTarget: fakeTarget,
          type: 'change',
        } as ChangeEvent<HTMLSelectElement>;
        onChange(fakeEvent);
      }
    },
    [setInternalValue, onChange, name],
  );

  // When the popover opens, set active to the currently selected item so
  // arrow-keys feel anchored, and scroll it into view.
  useEffect(() => {
    if (!open) return;
    const i = options.findIndex((o) => o.value === internalValue);
    setActive(i >= 0 ? i : 0);
  }, [open, options, internalValue]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>) => {
      if (!open) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setOpen(true);
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive((i) => {
          let next = i;
          for (let step = 1; step <= options.length; step++) {
            const candidate = (i + step) % options.length;
            if (!options[candidate]?.disabled) {
              next = candidate;
              break;
            }
          }
          return next;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive((i) => {
          let next = i;
          for (let step = 1; step <= options.length; step++) {
            const candidate = (i - step + options.length) % options.length;
            if (!options[candidate]?.disabled) {
              next = candidate;
              break;
            }
          }
          return next;
        });
      } else if (e.key === 'Home') {
        e.preventDefault();
        setActive(options.findIndex((o) => !o.disabled));
      } else if (e.key === 'End') {
        e.preventDefault();
        for (let i = options.length - 1; i >= 0; i--) {
          if (!options[i]?.disabled) {
            setActive(i);
            break;
          }
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const item = options[active];
        if (item && !item.disabled) choose(item.value);
      } else if (e.key === 'Tab') {
        setOpen(false);
      }
    },
    [open, options, active, choose],
  );

  return (
    <div ref={wrapperRef} className={cn('relative w-full', className)}>
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        id={id}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-invalid={invalid || undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onKeyDown}
        className={cn(
          'flex w-full items-center justify-between gap-2 text-left',
          'bg-surface text-text',
          'border border-border rounded-md',
          'transition-[box-shadow,border-color] duration-fast ease-standard',
          'focus-visible:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/30',
          'disabled:cursor-not-allowed disabled:opacity-60 disabled:bg-surface-muted',
          invalid && 'border-error-500 focus:border-error-500 focus:ring-error-500/30',
          sizeClasses,
        )}
      >
        <span
          className={cn(
            'truncate',
            !selected && 'text-text-tertiary',
          )}
        >
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            'h-4 w-4 shrink-0 text-text-tertiary transition-transform duration-fast ease-standard',
            open && 'rotate-180',
          )}
        />
      </button>

      {/* Hidden native input mirrors the value so the field works with
          uncontrolled <form> submission. */}
      {name ? (
        <input type="hidden" name={name} value={internalValue} required={required} />
      ) : null}

      {open ? (
        <div
          className={cn(
            'absolute z-popover mt-2 w-full overflow-hidden',
            'rounded-lg border border-border bg-surface-elevated shadow-lg',
            'animate-scale-in origin-top',
          )}
        >
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-activedescendant={
              options[active] ? `${listId}-${options[active].value}` : undefined
            }
            tabIndex={-1}
            className="max-h-64 overflow-y-auto p-1"
          >
            {options.map((opt, i) => {
              const isSelected = opt.value === internalValue;
              const isActive = i === active;
              return (
                <li key={opt.value}>
                  <button
                    type="button"
                    id={`${listId}-${opt.value}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={opt.disabled || undefined}
                    data-index={i}
                    onMouseMove={() => setActive(i)}
                    onClick={() => {
                      if (!opt.disabled) choose(opt.value);
                    }}
                    disabled={opt.disabled}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm min-h-[36px]',
                      'transition-colors duration-fast',
                      'disabled:cursor-not-allowed disabled:opacity-50',
                      isActive
                        ? 'bg-primary-500/10 text-text'
                        : 'text-text-secondary hover:text-text',
                      isSelected && 'font-medium text-text',
                    )}
                  >
                    <Check
                      aria-hidden="true"
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isSelected ? 'text-primary-500' : 'opacity-0',
                      )}
                    />
                    <span className="flex-1 truncate">{opt.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
});

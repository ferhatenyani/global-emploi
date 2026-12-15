'use client';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '../lib/cn';
import { useClickOutside } from '../lib/use-click-outside';
import { useControllableState } from '../lib/use-controllable-state';
import { useId } from '../lib/use-id';
import { useOnEscape } from '../lib/use-on-escape';

export interface ComboboxOption {
  value: string;
  label: string;
  description?: string;
}

export interface ComboboxProps {
  options: ComboboxOption[];
  value?: string | null;
  defaultValue?: string | null;
  onChange?: (value: string | null) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
  invalid?: boolean;
  /** Accessible label when no surrounding `<label>` exists. */
  'aria-label'?: string;
}

export function Combobox({
  options,
  value,
  defaultValue = null,
  onChange,
  placeholder = 'Sélectionner',
  searchPlaceholder = 'Rechercher',
  emptyMessage = 'Aucun résultat',
  size = 'md',
  disabled,
  invalid,
  className,
  'aria-label': ariaLabel,
}: ComboboxProps) {
  const [internalValue, setInternalValue] = useControllableState<string | null>({
    value,
    defaultValue,
    onChange,
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const listId = useId('combobox-list');

  useClickOutside(wrapperRef, () => setOpen(false), open);
  useOnEscape(open, () => setOpen(false));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.description?.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q),
    );
  }, [options, query]);

  const selected = options.find((o) => o.value === internalValue) ?? null;
  const sizeClasses =
    size === 'sm' ? 'h-9 px-3 text-sm' : size === 'lg' ? 'h-12 min-h-tap px-4 text-base' : 'h-11 min-h-tap px-3.5 text-base';

  const choose = (val: string) => {
    setInternalValue(val);
    setOpen(false);
    setQuery('');
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement | HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const item = filtered[active];
      if (item) choose(item.value);
    }
  };

  return (
    <div ref={wrapperRef} className={cn('relative w-full', className)}>
      <button
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onKeyDown}
        className={cn(
          'flex w-full items-center justify-between gap-2',
          'bg-surface text-text',
          'border border-border rounded-md',
          'transition-[box-shadow,border-color] duration-fast ease-standard',
          'focus-visible:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/30',
          'disabled:cursor-not-allowed disabled:opacity-60 disabled:bg-surface-muted',
          invalid && 'border-error-500 focus:border-error-500 focus:ring-error-500/30',
          sizeClasses,
        )}
      >
        <span className={cn('truncate text-left', !selected && 'text-text-tertiary')}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-text-tertiary" />
      </button>

      {open ? (
        <div
          className={cn(
            'absolute z-popover mt-2 w-full overflow-hidden',
            'rounded-lg border border-border bg-surface-elevated shadow-lg',
            'animate-scale-in origin-top',
          )}
        >
          <div className="border-b border-border p-2">
            <div className="flex items-center gap-2 rounded-md bg-surface-muted px-2.5 py-1.5">
              <Search aria-hidden="true" className="h-4 w-4 text-text-tertiary" />
              <input
                autoFocus
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onKeyDown}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-sm placeholder:text-text-tertiary focus:outline-none"
              />
            </div>
          </div>
          <ul
            id={listId}
            role="listbox"
            className="max-h-64 overflow-y-auto p-1"
          >
            {filtered.length === 0 ? (
              <li className="px-3 py-2 text-sm text-text-tertiary">{emptyMessage}</li>
            ) : (
              filtered.map((opt, i) => {
                const isSelected = opt.value === internalValue;
                const isActive = i === active;
                return (
                  <li key={opt.value}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(opt.value)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm',
                        'transition-colors duration-fast',
                        isActive ? 'bg-primary-500/10 text-text' : 'text-text-secondary',
                        isSelected && 'font-medium text-text',
                      )}
                    >
                      <Check
                        aria-hidden="true"
                        className={cn('h-4 w-4 shrink-0', isSelected ? 'text-primary-500' : 'opacity-0')}
                      />
                      <span className="flex-1 truncate">
                        {opt.label}
                        {opt.description ? (
                          <span className="ml-2 text-text-tertiary">{opt.description}</span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

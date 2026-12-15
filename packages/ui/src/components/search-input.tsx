'use client';
import { Search, X } from 'lucide-react';
import { forwardRef, useRef, type InputHTMLAttributes } from 'react';
import { cn } from '../lib/cn';
import { Input } from './input';

export interface SearchInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'type'> {
  size?: 'sm' | 'md' | 'lg';
  onClear?: () => void;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { className, value, onChange, onClear, placeholder = 'Rechercher', size = 'md', ...rest },
  ref,
) {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const setRefs = (node: HTMLInputElement | null) => {
    internalRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = node;
  };

  const showClear = !!value && String(value).length > 0;

  return (
    <Input
      ref={setRefs}
      type="search"
      size={size}
      value={value}
      onChange={onChange}
      placeholder={placeholder}
      leftAddon={<Search aria-hidden="true" />}
      rightAddon={
        showClear ? (
          <button
            type="button"
            aria-label="Effacer la recherche"
            className="pointer-events-auto inline-flex h-6 w-6 items-center justify-center rounded-full text-text-tertiary hover:bg-surface-muted hover:text-text"
            onClick={() => {
              onClear?.();
              if (!onClear && internalRef.current) {
                const nativeSetter = Object.getOwnPropertyDescriptor(
                  window.HTMLInputElement.prototype,
                  'value',
                )?.set;
                nativeSetter?.call(internalRef.current, '');
                internalRef.current.dispatchEvent(new Event('input', { bubbles: true }));
              }
            }}
          >
            <X aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        ) : null
      }
      className={cn(className)}
      {...rest}
    />
  );
});

'use client';
import { X } from 'lucide-react';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  selected?: boolean;
  removable?: boolean;
  onRemove?: () => void;
  leftIcon?: ReactNode;
  size?: 'sm' | 'md';
}

// Filter chip: toggleable, optionally removable via an inline X.
export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  { className, selected, removable, onRemove, leftIcon, size = 'md', children, disabled, onClick, ...rest },
  ref,
) {
  const sizeClasses = size === 'sm' ? 'h-7 px-2.5 text-xs gap-1' : 'h-9 px-3 text-sm gap-1.5';

  return (
    <button
      ref={ref}
      type="button"
      role="switch"
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex items-center rounded-full select-none border whitespace-nowrap',
        'transition-[background-color,border-color,box-shadow,transform] duration-fast ease-standard',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
        'active:translate-y-px',
        'disabled:cursor-not-allowed disabled:opacity-50',
        selected
          ? 'bg-primary-500 text-white border-primary-500 shadow-xs hover:bg-primary-600'
          : 'bg-surface text-text-secondary border-border hover:bg-surface-muted hover:text-text',
        sizeClasses,
        className,
      )}
      {...rest}
    >
      {leftIcon ? <span className="inline-flex shrink-0 [&_svg]:h-3.5 [&_svg]:w-3.5">{leftIcon}</span> : null}
      <span>{children}</span>
      {removable ? (
        <span
          role="button"
          tabIndex={0}
          aria-label="Retirer"
          className={cn(
            'ml-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full',
            selected ? 'hover:bg-white/20' : 'hover:bg-border',
          )}
          onClick={(e) => {
            e.stopPropagation();
            onRemove?.();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              e.stopPropagation();
              onRemove?.();
            }
          }}
        >
          <X aria-hidden="true" className="h-3 w-3" />
        </span>
      ) : null}
    </button>
  );
});

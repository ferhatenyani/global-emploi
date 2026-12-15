'use client';
import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  size?: 'sm' | 'md';
}

// iOS-style switch: pill track, white thumb, blue when on.
export const Switch = forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  { className, size = 'md', checked, disabled, ...rest },
  ref,
) {
  const dims =
    size === 'sm'
      ? 'h-6 w-10 [&_.thumb]:h-5 [&_.thumb]:w-5 [&:has(:checked)_.thumb]:translate-x-4'
      : 'h-7 w-12 [&_.thumb]:h-6 [&_.thumb]:w-6 [&:has(:checked)_.thumb]:translate-x-5';

  return (
    <label
      className={cn(
        'relative inline-flex shrink-0 cursor-pointer items-center rounded-full',
        'bg-border-strong',
        'transition-colors duration-base ease-standard',
        'has-[:checked]:bg-primary-500',
        'has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-primary-500/30',
        disabled && 'cursor-not-allowed opacity-50',
        dims,
        className,
      )}
    >
      <input
        ref={ref}
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        className="sr-only"
        {...rest}
      />
      <span
        aria-hidden="true"
        className={cn(
          'thumb translate-x-0.5 rounded-full bg-white shadow-sm ring-1 ring-black/5 dark:ring-black/20',
          'transition-transform duration-base ease-standard',
        )}
      />
    </label>
  );
});

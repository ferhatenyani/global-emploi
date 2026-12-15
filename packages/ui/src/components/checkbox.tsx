'use client';
import { Check, Minus } from 'lucide-react';
import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  size?: 'sm' | 'md';
  indeterminate?: boolean;
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { className, size = 'md', indeterminate, checked, disabled, ...rest },
  ref,
) {
  const dim = size === 'sm' ? 'h-4 w-4' : 'h-5 w-5';
  return (
    <label
      className={cn(
        'group relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[6px]',
        'bg-surface border border-border',
        'transition-[background-color,border-color,box-shadow] duration-fast ease-standard',
        'has-[:checked]:bg-primary-500 has-[:checked]:border-primary-500',
        indeterminate && 'bg-primary-500 border-primary-500',
        'has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-primary-500/30',
        disabled && 'cursor-not-allowed opacity-50',
        dim,
        className,
      )}
    >
      <input
        ref={(node) => {
          if (typeof ref === 'function') ref(node);
          else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = node;
          if (node) node.indeterminate = !!indeterminate;
        }}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        className="absolute inset-0 cursor-pointer opacity-0"
        {...rest}
      />
      {indeterminate ? (
        <Minus aria-hidden="true" className="h-3.5 w-3.5 text-white" strokeWidth={3} />
      ) : (
        <Check
          aria-hidden="true"
          className={cn('h-3.5 w-3.5 text-white', !checked && 'opacity-0', 'group-has-[:checked]:opacity-100')}
          strokeWidth={3}
        />
      )}
    </label>
  );
});

'use client';
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';

const inputStyles = cva(
  [
    'block w-full appearance-none',
    'bg-surface text-text placeholder:text-text-tertiary',
    'border border-border rounded-md',
    'transition-[box-shadow,border-color,background-color] duration-fast ease-standard',
    'focus-visible:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/30',
    'disabled:cursor-not-allowed disabled:opacity-60 disabled:bg-surface-muted',
    'read-only:bg-surface-muted read-only:focus:ring-0 read-only:focus:border-border',
    'tabular-nums',
  ].join(' '),
  {
    variants: {
      size: {
        sm: 'h-9 px-3 text-sm',
        md: 'h-11 min-h-tap px-3.5 text-base',
        lg: 'h-12 min-h-tap px-4 text-base',
      },
      invalid: {
        true: 'border-error-500 focus:border-error-500 focus:ring-error-500/30',
        false: '',
      },
    },
    defaultVariants: { size: 'md', invalid: false },
  },
);

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size'>,
    VariantProps<typeof inputStyles> {
  leftAddon?: ReactNode;
  rightAddon?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { size, invalid, leftAddon, rightAddon, className, ...rest },
  ref,
) {
  if (leftAddon || rightAddon) {
    return (
      <div className={cn('relative inline-flex w-full items-center')}>
        {leftAddon ? (
          <span className="pointer-events-none absolute start-3 inline-flex text-text-tertiary [&_svg]:h-4 [&_svg]:w-4">
            {leftAddon}
          </span>
        ) : null}
        <input
          ref={ref}
          className={cn(
            inputStyles({ size, invalid }),
            leftAddon && 'ps-9',
            rightAddon && 'pe-9',
            className,
          )}
          aria-invalid={invalid || undefined}
          {...rest}
        />
        {rightAddon ? (
          <span className="absolute end-3 inline-flex text-text-tertiary [&_svg]:h-4 [&_svg]:w-4">
            {rightAddon}
          </span>
        ) : null}
      </div>
    );
  }
  return (
    <input
      ref={ref}
      className={cn(inputStyles({ size, invalid }), className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
});

'use client';
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Spinner } from './spinner';

const iconButtonStyles = cva(
  [
    'inline-flex items-center justify-center shrink-0',
    'rounded-md',
    'transition-[background-color,box-shadow,transform,opacity] duration-fast ease-standard',
    'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
    'active:translate-y-px',
    'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
  ].join(' '),
  {
    variants: {
      variant: {
        primary: 'bg-primary-500 text-white hover:bg-primary-600 active:bg-primary-700 shadow-xs',
        secondary:
          'bg-surface text-text border border-border shadow-xs hover:bg-surface-muted active:bg-border',
        ghost:
          'bg-transparent text-text hover:bg-surface-muted active:bg-border',
        destructive:
          'bg-error-500 text-white hover:bg-error-600 active:bg-error-700 shadow-xs focus-visible:ring-error-500/30',
      },
      size: {
        sm: 'h-9 w-9 min-h-[36px] min-w-[36px] [&_svg]:h-4 [&_svg]:w-4',
        md: 'h-11 w-11 min-h-tap min-w-tap [&_svg]:h-5 [&_svg]:w-5',
        lg: 'h-12 w-12 min-h-tap min-w-tap [&_svg]:h-6 [&_svg]:w-6',
      },
    },
    defaultVariants: { variant: 'ghost', size: 'md' },
  },
);

export interface IconButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof iconButtonStyles> {
  /** Required for accessibility on icon-only buttons. */
  'aria-label': string;
  loading?: boolean;
  children: ReactNode;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant, size, loading, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(iconButtonStyles({ variant, size }), className)}
      {...rest}
    >
      {loading ? <Spinner size={size === 'lg' ? 'sm' : 'xs'} /> : children}
    </button>
  );
});

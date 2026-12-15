'use client';
import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Spinner } from './spinner';

// Apple-style: primary uses the system blue; pressed states use a subtle
// translate + opacity dip; focus is the standard 4px primary ring at 30%.
const buttonStyles = cva(
  [
    'inline-flex items-center justify-center gap-2',
    'rounded-md font-medium select-none',
    'transition-[background-color,box-shadow,transform,opacity] duration-fast ease-standard',
    'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
    'active:translate-y-px',
    'disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
    'whitespace-nowrap tabular-nums',
  ].join(' '),
  {
    variants: {
      variant: {
        primary: [
          'bg-primary-500 text-white shadow-xs',
          'hover:bg-primary-600',
          'active:bg-primary-700',
        ].join(' '),
        secondary: [
          'bg-surface text-text border border-border shadow-xs',
          'hover:bg-surface-muted',
          'active:bg-border',
        ].join(' '),
        ghost: [
          'bg-transparent text-text',
          'hover:bg-surface-muted',
          'active:bg-border',
        ].join(' '),
        destructive: [
          'bg-error-500 text-white shadow-xs',
          'hover:bg-error-600',
          'active:bg-error-700',
          'focus-visible:ring-error-500/30',
        ].join(' '),
        // Brand secondary — solid green (#16C47F). Use when the action is
        // affirmative / positive / "saved-and-happy" (bookmark toggle, "Done",
        // step-complete, notification-configured). Not for main conversion
        // CTAs — those stay `primary`.
        success: [
          'bg-secondary-500 text-white shadow-xs',
          'hover:bg-secondary-600',
          'active:bg-secondary-700',
          'focus-visible:ring-secondary-500/30',
        ].join(' '),
        // Brand accent — solid amber (#FFB400). Use for warm attention CTAs
        // that aren't warnings ("Configurer", "Découvrir", "Essayer"). Text
        // stays near-black because amber-500 is too pale for white text at
        // WCAG AA on button-sized surfaces.
        accent: [
          'bg-accent-500 text-neutral-900 shadow-xs',
          'hover:bg-accent-600 hover:text-white',
          'active:bg-accent-700 active:text-white',
          'focus-visible:ring-accent-500/40',
        ].join(' '),
        link: [
          'bg-transparent text-primary-600 dark:text-primary-400 px-0 py-0',
          'hover:underline underline-offset-4',
          'active:text-primary-700 dark:active:text-primary-300',
        ].join(' '),
      },
      size: {
        sm: 'h-9 min-h-[36px] px-3 text-sm gap-1.5',
        md: 'h-11 min-h-tap px-4 text-base',
        lg: 'h-12 min-h-tap px-5 text-base',
      },
      block: {
        true: 'w-full',
        false: '',
      },
    },
    compoundVariants: [
      { variant: 'link', size: 'sm', class: 'h-auto min-h-0 px-0' },
      { variant: 'link', size: 'md', class: 'h-auto min-h-0 px-0' },
      { variant: 'link', size: 'lg', class: 'h-auto min-h-0 px-0' },
    ],
    defaultVariants: { variant: 'primary', size: 'md', block: false },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonStyles> {
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, block, loading, leftIcon, rightIcon, disabled, className, children, type = 'button', ...rest },
  ref,
) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      className={cn(buttonStyles({ variant, size, block }), className)}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <Spinner size={size === 'lg' ? 'sm' : 'xs'} />
      ) : leftIcon ? (
        <span className="-ml-0.5 inline-flex shrink-0">{leftIcon}</span>
      ) : null}
      <span className={cn(loading && 'opacity-90')}>{children}</span>
      {!loading && rightIcon ? <span className="-mr-0.5 inline-flex shrink-0">{rightIcon}</span> : null}
    </button>
  );
});

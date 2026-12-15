import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

const badgeStyles = cva(
  'inline-flex items-center gap-1 rounded-full font-medium whitespace-nowrap select-none border',
  {
    variants: {
      variant: {
        default: 'bg-surface-muted text-text-secondary border-border',
        primary: 'bg-primary-50 text-primary-700 border-primary-100 dark:bg-primary-500/10 dark:text-primary-300 dark:border-primary-500/20',
        secondary: 'bg-secondary-50 text-secondary-700 border-secondary-100 dark:bg-secondary-500/10 dark:text-secondary-300 dark:border-secondary-500/20',
        accent: 'bg-accent-50 text-accent-700 border-accent-100 dark:bg-accent-500/10 dark:text-accent-300 dark:border-accent-500/20',
        success: 'bg-success-50 text-success-700 border-success-100 dark:bg-success-500/10 dark:text-success-300 dark:border-success-500/20',
        warning: 'bg-warning-50 text-warning-700 border-warning-100 dark:bg-warning-500/10 dark:text-warning-300 dark:border-warning-500/20',
        error: 'bg-error-50 text-error-700 border-error-100 dark:bg-error-500/10 dark:text-error-300 dark:border-error-500/20',
        info: 'bg-info-50 text-info-700 border-info-100 dark:bg-info-500/10 dark:text-info-300 dark:border-info-500/20',
        neutral: 'bg-neutral-100 text-neutral-700 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700',
        solid: 'bg-primary-500 text-white border-primary-500',
      },
      size: {
        sm: 'text-xs px-2 py-0.5 [&_svg]:h-3 [&_svg]:w-3',
        md: 'text-xs px-2.5 py-1 [&_svg]:h-3.5 [&_svg]:w-3.5',
      },
    },
    defaultVariants: { variant: 'default', size: 'md' },
  },
);

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeStyles> {
  /** Tiny status dot prefix in the badge color. */
  dot?: boolean;
}

export const Badge = forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { variant, size, dot, className, children, ...rest },
  ref,
) {
  return (
    <span ref={ref} className={cn(badgeStyles({ variant, size }), className)} {...rest}>
      {dot ? <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" /> : null}
      {children}
    </span>
  );
});

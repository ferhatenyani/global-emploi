import { forwardRef, type HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  /** Use `elevated` for the floating-on-bg feel; `flat` for inline content modules. */
  variant?: 'elevated' | 'flat' | 'outline';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

const paddingMap = { none: '', sm: 'p-3', md: 'p-4 sm:p-5', lg: 'p-5 sm:p-7' } as const;

export const Card = forwardRef<HTMLDivElement, CardProps>(function Card(
  { variant = 'elevated', padding = 'md', interactive, className, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn(
        'bg-surface text-text rounded-lg',
        variant === 'elevated' && 'shadow-sm border border-border/60',
        variant === 'flat' && 'border border-transparent',
        variant === 'outline' && 'border border-border',
        interactive &&
          'transition-[box-shadow,transform] duration-base ease-standard hover:shadow-md hover:-translate-y-px focus-within:ring-4 focus-within:ring-primary-500/30',
        paddingMap[padding],
        className,
      )}
      {...rest}
    />
  );
});

export const CardHeader = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function CardHeader(
  { className, ...rest },
  ref,
) {
  return <div ref={ref} className={cn('mb-3 flex items-start justify-between gap-3', className)} {...rest} />;
});

export const CardTitle = forwardRef<HTMLHeadingElement, HTMLAttributes<HTMLHeadingElement>>(function CardTitle(
  { className, ...rest },
  ref,
) {
  return <h3 ref={ref} className={cn('text-base font-semibold tracking-tight text-text', className)} {...rest} />;
});

export const CardDescription = forwardRef<HTMLParagraphElement, HTMLAttributes<HTMLParagraphElement>>(function CardDescription(
  { className, ...rest },
  ref,
) {
  return <p ref={ref} className={cn('text-sm text-text-secondary', className)} {...rest} />;
});

export const CardBody = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function CardBody(
  { className, ...rest },
  ref,
) {
  return <div ref={ref} className={cn('text-sm text-text-secondary', className)} {...rest} />;
});

export const CardFooter = forwardRef<HTMLDivElement, HTMLAttributes<HTMLDivElement>>(function CardFooter(
  { className, ...rest },
  ref,
) {
  return <div ref={ref} className={cn('mt-4 flex flex-wrap items-center justify-between gap-3', className)} {...rest} />;
});

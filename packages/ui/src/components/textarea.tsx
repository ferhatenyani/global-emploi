'use client';
import { forwardRef, type TextareaHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export interface TextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  invalid?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  { invalid, className, rows = 4, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(
        'block w-full appearance-none resize-y',
        'bg-surface text-text placeholder:text-text-tertiary',
        'border border-border rounded-md px-3.5 py-2.5 text-base',
        'transition-[box-shadow,border-color,background-color] duration-fast ease-standard',
        'focus-visible:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/30',
        'disabled:cursor-not-allowed disabled:opacity-60 disabled:bg-surface-muted',
        invalid && 'border-error-500 focus:border-error-500 focus:ring-error-500/30',
        className,
      )}
      {...rest}
    />
  );
});

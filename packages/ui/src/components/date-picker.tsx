'use client';
import { forwardRef, type InputHTMLAttributes } from 'react';
import { cn } from '../lib/cn';

// Native date inputs are the right call here: the platform pickers on iOS,
// Android and modern browsers are excellent and accessible. We just style
// the chrome to match the rest of the system.
export interface DatePickerProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  size?: 'sm' | 'md' | 'lg';
  invalid?: boolean;
}

const sizeClasses = (size: 'sm' | 'md' | 'lg') =>
  size === 'sm' ? 'h-9 px-3 text-sm' : size === 'lg' ? 'h-12 min-h-tap px-4 text-base' : 'h-11 min-h-tap px-3.5 text-base';

export const DatePicker = forwardRef<HTMLInputElement, DatePickerProps>(function DatePicker(
  { className, size = 'md', invalid, ...rest },
  ref,
) {
  return (
    <input
      ref={ref}
      type="date"
      aria-invalid={invalid || undefined}
      className={cn(
        'block w-full appearance-none',
        'bg-surface text-text placeholder:text-text-tertiary tabular-nums',
        'border border-border rounded-md',
        'transition-[box-shadow,border-color] duration-fast ease-standard',
        'focus-visible:outline-none focus:border-primary-500 focus:ring-4 focus:ring-primary-500/30',
        'disabled:cursor-not-allowed disabled:opacity-60 disabled:bg-surface-muted',
        invalid && 'border-error-500 focus:border-error-500 focus:ring-error-500/30',
        sizeClasses(size),
        className,
      )}
      {...rest}
    />
  );
});

export interface DateRangePickerProps {
  startValue?: string;
  endValue?: string;
  onStartChange?: (val: string) => void;
  onEndChange?: (val: string) => void;
  size?: 'sm' | 'md' | 'lg';
  startLabel?: string;
  endLabel?: string;
  className?: string;
  disabled?: boolean;
  min?: string;
  max?: string;
}

export function DateRangePicker({
  startValue,
  endValue,
  onStartChange,
  onEndChange,
  size = 'md',
  startLabel = 'Du',
  endLabel = 'Au',
  className,
  disabled,
  min,
  max,
}: DateRangePickerProps) {
  return (
    <div className={cn('grid grid-cols-1 gap-2 sm:grid-cols-2', className)}>
      <label className="flex flex-col gap-1 text-xs text-text-secondary">
        {startLabel}
        <DatePicker
          size={size}
          value={startValue}
          min={min}
          max={endValue ?? max}
          disabled={disabled}
          onChange={(e) => onStartChange?.(e.target.value)}
        />
      </label>
      <label className="flex flex-col gap-1 text-xs text-text-secondary">
        {endLabel}
        <DatePicker
          size={size}
          value={endValue}
          min={startValue ?? min}
          max={max}
          disabled={disabled}
          onChange={(e) => onEndChange?.(e.target.value)}
        />
      </label>
    </div>
  );
}

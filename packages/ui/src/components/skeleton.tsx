import type { HTMLAttributes } from 'react';
import { cn } from '../lib/cn';

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  variant?: 'text' | 'circle' | 'rect' | 'card';
  /** Inline width override. Numbers are treated as px. */
  width?: string | number;
  height?: string | number;
  lines?: number;
}

export function Skeleton({
  variant = 'rect',
  width,
  height,
  lines = 1,
  className,
  style,
  ...rest
}: SkeletonProps) {
  const shimmer =
    'relative overflow-hidden bg-surface-muted before:absolute before:inset-0 before:-translate-x-full before:bg-gradient-to-r before:from-transparent before:via-black/[0.06] before:to-transparent before:animate-shimmer dark:before:via-white/[0.06]';

  if (variant === 'text' && lines > 1) {
    return (
      <div className={cn('flex flex-col gap-2', className)} {...rest}>
        {Array.from({ length: lines }).map((_, i) => (
          <div
            key={i}
            className={cn('h-4 rounded-md', shimmer)}
            style={{ width: i === lines - 1 ? '70%' : '100%' }}
          />
        ))}
      </div>
    );
  }

  const base =
    variant === 'circle'
      ? 'rounded-full'
      : variant === 'text'
        ? 'h-4 rounded-md'
        : variant === 'card'
          ? 'h-32 rounded-lg'
          : 'rounded-md';

  return (
    <div
      aria-hidden="true"
      className={cn(shimmer, base, className)}
      style={{
        width: typeof width === 'number' ? `${width}px` : width,
        height: typeof height === 'number' ? `${height}px` : height,
        ...style,
      }}
      {...rest}
    />
  );
}

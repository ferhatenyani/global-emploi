'use client';
import { forwardRef, useState, type ImgHTMLAttributes } from 'react';
import { cn } from '../lib/cn';
import { safeAvatarSrc } from './avatar-src';

export { safeAvatarSrc };

export interface AvatarProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'size'> {
  src?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** Decorative ring for online/featured users. */
  ring?: boolean;
}

const sizeMap = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
} as const;

function initialsFrom(name: string | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
}

// Lightweight deterministic hue from name so fallbacks don't all look identical.
function hueFrom(name: string | undefined): number {
  if (!name) return 210;
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  return hash % 360;
}

export const Avatar = forwardRef<HTMLSpanElement, AvatarProps>(function Avatar(
  { src, name, size = 'md', ring, className, alt, ...rest },
  ref,
) {
  const [failed, setFailed] = useState(false);
  const safeSrc = safeAvatarSrc(src);
  const showImage = !!safeSrc && !failed;
  const initials = initialsFrom(name);
  const hue = hueFrom(name);

  return (
    <span
      ref={ref}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-medium',
        'bg-surface-muted text-text border border-border',
        ring && 'ring-2 ring-primary-500/50 ring-offset-2 ring-offset-bg',
        sizeMap[size],
        className,
      )}
      aria-label={name ? alt ?? name : undefined}
    >
      {showImage ? (
        <img
          src={safeSrc!}
          alt={alt ?? name ?? ''}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
          {...rest}
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center bg-[hsl(var(--avatar-h)_65%_92%)] text-[hsl(var(--avatar-h)_55%_28%)] dark:bg-[hsl(var(--avatar-h)_45%_22%)] dark:text-[hsl(var(--avatar-h)_75%_82%)]"
          style={{ ['--avatar-h' as string]: `${hue}deg` }}
        >
          {initials}
        </span>
      )}
    </span>
  );
});

import type { ComponentProps } from 'react';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { cn } from '@jobmarket/ui';

/**
 * Anchor styled to match the `@jobmarket/ui` Button primitive. Use this when
 * the action is *navigation* (Next router push, hash anchor) rather than an
 * imperative action — putting a real `<button>` inside an `<a>` is invalid
 * HTML, so we keep the semantics clean by rendering an `<a>` directly.
 *
 * Mirrors the same `variant` / `size` / `block` taxonomy as Button.
 *
 * `Link` comes from `@/i18n/navigation` (next-intl wrapper) so the current
 * locale prefix is preserved across navigations. We derive `LinkProps` from
 * the wrapper's own props via `ComponentProps<typeof Link>` — the wrapper is
 * a superset of next/link's Link, so the `href` typing behavior is preserved.
 */

type LinkProps = ComponentProps<typeof Link>;

type Variant = 'primary' | 'secondary' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

const VARIANT_CLASS: Record<Variant, string> = {
  primary: 'bg-primary-500 text-white shadow-xs hover:bg-primary-600 active:bg-primary-700',
  secondary:
    'bg-surface text-text border border-border shadow-xs hover:bg-surface-muted active:bg-border',
  ghost:
    'bg-transparent text-text hover:bg-surface-muted active:bg-border',
};

const SIZE_CLASS: Record<Size, string> = {
  sm: 'h-9 min-h-[36px] px-3 text-sm gap-1.5',
  md: 'h-11 min-h-tap px-4 text-base',
  lg: 'h-12 min-h-tap px-5 text-base',
};

export interface LinkButtonProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: LinkProps['href'];
  variant?: Variant;
  size?: Size;
  block?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  prefetch?: LinkProps['prefetch'];
}

export function LinkButton({
  href,
  variant = 'primary',
  size = 'md',
  block = false,
  leftIcon,
  rightIcon,
  className,
  children,
  prefetch,
  ...rest
}: LinkButtonProps) {
  return (
    <Link
      href={href}
      prefetch={prefetch}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-md font-medium select-none',
        'transition-[background-color,box-shadow,transform,opacity] duration-fast ease-standard',
        'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
        'active:translate-y-px whitespace-nowrap tabular-nums',
        VARIANT_CLASS[variant],
        SIZE_CLASS[size],
        block && 'w-full',
        className,
      )}
      {...rest}
    >
      {leftIcon ? <span className="-ms-0.5 inline-flex shrink-0">{leftIcon}</span> : null}
      <span>{children}</span>
      {rightIcon ? <span className="-me-0.5 inline-flex shrink-0">{rightIcon}</span> : null}
    </Link>
  );
}

'use client';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface MobileBottomNavProps {
  children: ReactNode;
  className?: string;
}

// 4–5 tab bar. Honors safe-area on iOS via env(safe-area-inset-bottom).
export function MobileBottomNav({ children, className }: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Navigation principale"
      className={cn(
        'fixed inset-x-0 bottom-0 z-fixed border-t border-border bg-bg/90 backdrop-blur',
        'supports-[backdrop-filter]:bg-bg/75',
        'md:hidden',
        className,
      )}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <ul className="mx-auto flex max-w-md items-stretch justify-around">
        {children}
      </ul>
    </nav>
  );
}

export interface MobileBottomNavItemProps {
  href: string;
  icon: ReactNode;
  label: string;
  active?: boolean;
  badge?: ReactNode;
}

export function MobileBottomNavItem({ href, icon, label, active, badge }: MobileBottomNavItemProps) {
  return (
    <li className="flex-1">
      <a
        href={href}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'relative mx-auto flex h-14 min-h-tap min-w-tap flex-col items-center justify-center gap-0.5',
          'transition-colors duration-fast',
          'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
          active ? 'text-primary-500' : 'text-text-tertiary hover:text-text',
        )}
      >
        <span className="relative inline-flex h-6 w-6 items-center justify-center [&_svg]:h-6 [&_svg]:w-6">
          {icon}
          {badge !== undefined ? (
            <span className="absolute -right-1.5 -top-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-error-500 px-1 text-[10px] font-semibold text-white">
              {badge}
            </span>
          ) : null}
        </span>
        <span className="text-[10px] font-medium">{label}</span>
      </a>
    </li>
  );
}

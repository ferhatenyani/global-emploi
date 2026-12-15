'use client';
import { Menu, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { IconButton } from './icon-button';

export interface NavbarProps {
  /** Brand/logo slot — typically a link with text + mark. */
  brand: ReactNode;
  /** Inline nav items shown on >=md. */
  items?: ReactNode;
  /** Actions on the right (avatar, CTA, etc.). */
  actions?: ReactNode;
  /** Content shown in the mobile drawer when burger is open. Defaults to `items`. */
  mobileContent?: ReactNode;
  /** Glass-blur translucent surface as you scroll past the top. */
  sticky?: boolean;
  className?: string;
  /** aria-labels for the mobile burger button. Fallback to French so admin
   *  (no i18n) keeps working; web consumers pass translated labels. */
  openMenuLabel?: string;
  closeMenuLabel?: string;
}

export function Navbar({
  brand,
  items,
  actions,
  mobileContent,
  sticky = true,
  className,
  openMenuLabel = 'Ouvrir le menu',
  closeMenuLabel = 'Fermer le menu',
}: NavbarProps) {
  const [open, setOpen] = useState(false);

  return (
    <header
      className={cn(
        'w-full bg-bg/85 backdrop-blur supports-[backdrop-filter]:bg-bg/70',
        'border-b border-border',
        sticky && 'sticky top-0 z-fixed',
        className,
      )}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          {items ? (
            <IconButton
              aria-label={open ? closeMenuLabel : openMenuLabel}
              variant="ghost"
              size="sm"
              className="md:hidden"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X /> : <Menu />}
            </IconButton>
          ) : null}
          <div className="min-w-0 flex items-center">{brand}</div>
          {items ? <nav className="ml-4 hidden items-center gap-1 md:flex">{items}</nav> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">{actions}</div>
      </div>
      {items && open ? (
        <div className="border-t border-border md:hidden">
          <div className="mx-auto flex max-w-7xl flex-col gap-1 px-3 py-3">
            {mobileContent ?? items}
          </div>
        </div>
      ) : null}
    </header>
  );
}

export interface NavbarLinkProps {
  href: string;
  active?: boolean;
  children: ReactNode;
  className?: string;
  /** Optional badge content (e.g. unread count). */
  badge?: ReactNode;
}

export function NavbarLink({ href, active, children, className, badge }: NavbarLinkProps) {
  return (
    <a
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'relative inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium',
        'transition-colors duration-fast focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
        active ? 'text-text' : 'text-text-secondary hover:bg-surface-muted hover:text-text',
        className,
      )}
    >
      <span>{children}</span>
      {badge !== undefined ? (
        <span className="ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary-500 px-1.5 text-xs font-medium text-white">
          {badge}
        </span>
      ) : null}
      {active ? (
        <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary-500" />
      ) : null}
    </a>
  );
}

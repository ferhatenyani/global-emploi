'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn';
import { IconButton } from './icon-button';

interface SidebarCtx {
  collapsed: boolean;
}
const SidebarContext = createContext<SidebarCtx>({ collapsed: false });

export interface SidebarProps {
  brand?: ReactNode;
  /** Initial collapsed state (uncontrolled). */
  defaultCollapsed?: boolean;
  /** Bottom slot (footer): typically the current admin / signout. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Sidebar({ brand, defaultCollapsed = false, footer, children, className }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  return (
    <SidebarContext.Provider value={{ collapsed }}>
      <aside
        data-collapsed={collapsed}
        className={cn(
          'group/sidebar sticky top-0 hidden h-dvh shrink-0 flex-col self-start border-r border-border bg-surface text-text',
          'transition-[width] duration-base ease-standard',
          collapsed ? 'w-[68px]' : 'w-[256px]',
          'lg:flex',
          className,
        )}
      >
        <div className="flex h-14 items-center justify-between gap-2 px-3">
          <div className={cn('flex min-w-0 items-center gap-2', collapsed && 'justify-center')}>
            {brand}
          </div>
          <IconButton
            aria-label={collapsed ? 'Déplier la barre latérale' : 'Replier la barre latérale'}
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? <ChevronRight /> : <ChevronLeft />}
          </IconButton>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 py-3">{children}</nav>
        {footer ? <div className="border-t border-border p-3">{footer}</div> : null}
      </aside>
    </SidebarContext.Provider>
  );
}

export interface SidebarItemProps {
  href?: string;
  icon: ReactNode;
  label: string;
  active?: boolean;
  badge?: ReactNode;
  onClick?: () => void;
  className?: string;
}

export function SidebarItem({ href, icon, label, active, badge, onClick, className }: SidebarItemProps) {
  const { collapsed } = useContext(SidebarContext);
  const Tag: 'a' | 'button' = href ? 'a' : 'button';
  return (
    <Tag
      href={href as string | undefined}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        'group/item relative flex h-10 items-center gap-3 rounded-md px-2.5 text-sm font-medium',
        'transition-colors duration-fast focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
        active
          ? 'bg-primary-500/10 text-primary-700 dark:text-primary-300'
          : 'text-text-secondary hover:bg-surface-muted hover:text-text',
        collapsed && 'justify-center px-0',
        className,
      )}
    >
      <span className={cn('inline-flex h-5 w-5 shrink-0 items-center justify-center [&_svg]:h-5 [&_svg]:w-5')}>
        {icon}
      </span>
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
      {!collapsed && badge !== undefined ? (
        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary-500 px-1.5 text-xs font-medium text-white">
          {badge}
        </span>
      ) : null}
      {active ? (
        <span aria-hidden="true" className="absolute inset-y-1.5 left-0 w-0.5 rounded-r-full bg-primary-500" />
      ) : null}
    </Tag>
  );
}

export function SidebarSection({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  const { collapsed } = useContext(SidebarContext);
  return (
    <div className={cn('mt-3 flex flex-col gap-0.5 first:mt-0', className)}>
      {title && !collapsed ? (
        <div className="px-2.5 pb-1.5 pt-2 text-[10px] font-semibold uppercase tracking-wider text-text-tertiary">
          {title}
        </div>
      ) : null}
      {children}
    </div>
  );
}

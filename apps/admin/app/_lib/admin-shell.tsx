import type { ReactNode } from 'react';

/**
 * Lightweight scaffolding shared across the management pages while the global
 * admin shell (sidebar, top nav, breadcrumbs) is owned by another agent. We
 * deliberately stay neutral here: a centered max-width content column with
 * comfortable padding that will sit nicely under any future global shell.
 */
export function AdminPageShell({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="flex flex-col gap-6 sm:gap-8">{children}</div>
    </div>
  );
}

export interface PageHeaderProps {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Right-aligned actions cluster. Stack vertically on mobile. */
  actions?: ReactNode;
  /** Small meta line under the title (e.g. last sync timestamp). */
  meta?: ReactNode;
}

export function PageHeader({ eyebrow, title, description, meta, actions }: PageHeaderProps) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        {eyebrow ? (
          <div className="mb-2 text-xs font-medium uppercase tracking-wide text-text-tertiary">{eyebrow}</div>
        ) : null}
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-text sm:text-3xl">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-pretty text-sm text-text-secondary sm:text-base">{description}</p>
        ) : null}
        {meta ? <div className="mt-2 text-xs text-text-tertiary">{meta}</div> : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap sm:justify-end">{actions}</div>
      ) : null}
    </header>
  );
}

/**
 * A filter rail that wraps gracefully on mobile and stays inline on desktop.
 * Children should be a sequence of Select/Combobox/SearchInput etc.
 */
export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-border/60 bg-surface p-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

import { ChevronRight } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface BreadcrumbItem {
  label: ReactNode;
  href?: string;
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[];
  className?: string;
  separator?: ReactNode;
}

export function Breadcrumbs({ items, className, separator }: BreadcrumbsProps) {
  return (
    <nav aria-label="Fil d'Ariane" className={cn('w-full', className)}>
      <ol className="flex flex-wrap items-center gap-1 text-sm text-text-secondary">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          return (
            <Fragment key={i}>
              <li>
                {item.href && !last ? (
                  <a
                    href={item.href}
                    className="rounded-md px-1 py-0.5 hover:bg-surface-muted hover:text-text focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
                  >
                    {item.label}
                  </a>
                ) : (
                  <span aria-current={last ? 'page' : undefined} className={cn('px-1 py-0.5', last && 'font-medium text-text')}>
                    {item.label}
                  </span>
                )}
              </li>
              {!last ? (
                <li aria-hidden="true" className="text-text-tertiary [&_svg]:h-3.5 [&_svg]:w-3.5">
                  {separator ?? <ChevronRight />}
                </li>
              ) : null}
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}

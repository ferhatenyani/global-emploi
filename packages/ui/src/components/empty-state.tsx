import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** Center align (default) or align left for inline use. */
  align?: 'center' | 'left';
}

export function EmptyState({ icon, title, description, action, className, align = 'center' }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-dashed border-border bg-surface px-6 py-10',
        align === 'center' ? 'items-center text-center' : 'items-start text-left',
        className,
      )}
    >
      {icon ? (
        <div
          className={cn(
            'flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text-tertiary [&_svg]:h-6 [&_svg]:w-6',
          )}
        >
          {icon}
        </div>
      ) : null}
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold tracking-tight text-text">{title}</h3>
        {description ? (
          <p className="max-w-md text-sm text-text-secondary">{description}</p>
        ) : null}
      </div>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

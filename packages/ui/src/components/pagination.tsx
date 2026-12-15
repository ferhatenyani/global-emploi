'use client';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../lib/cn';
import { IconButton } from './icon-button';

export interface PaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (next: number) => void;
  className?: string;
  /** Override accessible labels for i18n. */
  labels?: {
    previous?: string;
    next?: string;
    of?: string;
    summary?: (start: number, end: number, total: number) => string;
  };
}

// Compact pager with a numeric strip on >=sm (1 … 4 5 6 … 12) and just
// "5 / 12" on mobile so it stays one tap-row.
function buildStrip(page: number, totalPages: number): (number | 'gap')[] {
  if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const around = (n: number) => [n - 1, n, n + 1].filter((x) => x > 1 && x < totalPages);
  const out: (number | 'gap')[] = [1];
  const middle = around(page);
  if ((middle[0] ?? 2) > 2) out.push('gap');
  out.push(...middle);
  if ((middle[middle.length - 1] ?? totalPages - 1) < totalPages - 1) out.push('gap');
  out.push(totalPages);
  return out;
}

export function Pagination({ page, pageSize, total, onPageChange, className, labels }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  const strip = buildStrip(safePage, totalPages);
  const summary =
    labels?.summary?.(start, end, total) ??
    `${start}–${end} sur ${total.toLocaleString('fr-FR')}`;

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex w-full flex-wrap items-center justify-between gap-3', className)}
    >
      <span className="text-sm text-text-secondary tabular-nums">{summary}</span>

      <div className="flex items-center gap-1">
        <IconButton
          aria-label={labels?.previous ?? 'Page précédente'}
          variant="secondary"
          size="sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft />
        </IconButton>

        <div className="hidden items-center gap-1 sm:flex">
          {strip.map((item, i) =>
            item === 'gap' ? (
              <span key={`gap-${i}`} className="px-1 text-text-tertiary">
                …
              </span>
            ) : (
              <button
                key={item}
                type="button"
                aria-current={item === safePage ? 'page' : undefined}
                onClick={() => onPageChange(item)}
                className={cn(
                  'inline-flex h-9 min-w-[36px] items-center justify-center rounded-md px-2 text-sm tabular-nums',
                  'transition-colors duration-fast focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
                  item === safePage
                    ? 'bg-primary-500 text-white'
                    : 'text-text-secondary hover:bg-surface-muted hover:text-text',
                )}
              >
                {item}
              </button>
            ),
          )}
        </div>

        <span className="text-sm text-text-secondary tabular-nums sm:hidden">
          {safePage} {labels?.of ?? '/'} {totalPages}
        </span>

        <IconButton
          aria-label={labels?.next ?? 'Page suivante'}
          variant="secondary"
          size="sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          <ChevronRight />
        </IconButton>
      </div>
    </nav>
  );
}

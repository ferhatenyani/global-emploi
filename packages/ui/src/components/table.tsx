'use client';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { type ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface TableColumn<T> {
  id: string;
  header: ReactNode;
  /** Render a row cell. Receives the row + zero-based index. */
  cell: (row: T, index: number) => ReactNode;
  /** Short, plain-text label used on mobile where the table collapses into cards. */
  mobileLabel?: string;
  sortable?: boolean;
  align?: 'start' | 'center' | 'end';
  /** Hidden until >=sm/md/lg breakpoint. `'always'` means always shown. */
  hideBelow?: 'sm' | 'md' | 'lg' | 'always';
  /** Optional fixed width (Tailwind class, e.g. `w-40`). */
  className?: string;
}

export interface TableSort {
  columnId: string;
  direction: 'asc' | 'desc';
}

export interface TableProps<T> {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  sort?: TableSort | null;
  onSortChange?: (next: TableSort) => void;
  /** Display when `rows` is empty. */
  empty?: ReactNode;
  /** When true, header sticks to the scroll container top. */
  stickyHeader?: boolean;
  className?: string;
  /** Optional click handler for a row (does NOT replace cell links). */
  onRowClick?: (row: T) => void;
  /** Display row as primary "card" on mobile. */
  mobileCardRender?: (row: T) => ReactNode;
}

const ALIGN: Record<NonNullable<TableColumn<unknown>['align']>, string> = {
  start: 'text-left',
  center: 'text-center',
  end: 'text-right',
};

const HIDE: Record<NonNullable<TableColumn<unknown>['hideBelow']>, string> = {
  always: '',
  sm: 'hidden sm:table-cell',
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
};

export function Table<T>({
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
  empty,
  stickyHeader,
  className,
  onRowClick,
  mobileCardRender,
}: TableProps<T>) {
  const hasRows = rows.length > 0;

  const toggleSort = (col: TableColumn<T>) => {
    if (!col.sortable || !onSortChange) return;
    const direction: TableSort['direction'] =
      sort?.columnId === col.id && sort.direction === 'asc' ? 'desc' : 'asc';
    onSortChange({ columnId: col.id, direction });
  };

  return (
    <div className={cn('w-full', className)}>
      {/* Desktop table */}
      <div className={cn('hidden overflow-x-auto rounded-lg border border-border md:block', stickyHeader && 'max-h-[70vh]')}>
        <table className="w-full border-collapse text-sm">
          <thead className={cn('bg-surface-muted text-text-secondary', stickyHeader && 'sticky top-0 z-raised')}>
            <tr>
              {columns.map((col) => {
                const sortedHere = sort?.columnId === col.id;
                return (
                  <th
                    key={col.id}
                    scope="col"
                    aria-sort={sortedHere ? (sort?.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
                    className={cn(
                      'px-4 py-3 font-medium text-xs uppercase tracking-wide whitespace-nowrap',
                      ALIGN[col.align ?? 'start'],
                      col.hideBelow && HIDE[col.hideBelow],
                      col.className,
                    )}
                  >
                    {col.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(col)}
                        className="inline-flex items-center gap-1 rounded hover:text-text focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
                      >
                        <span>{col.header}</span>
                        {sortedHere ? (
                          sort?.direction === 'asc' ? (
                            <ChevronUp aria-hidden="true" className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
                          )
                        ) : (
                          <ChevronUp aria-hidden="true" className="h-3.5 w-3.5 opacity-0" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface">
            {hasRows ? (
              rows.map((row, index) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    onRowClick && 'cursor-pointer transition-colors hover:bg-primary-500/[0.04]',
                  )}
                >
                  {columns.map((col) => (
                    <td
                      key={col.id}
                      className={cn(
                        'px-4 py-3 align-middle text-text',
                        ALIGN[col.align ?? 'start'],
                        col.hideBelow && HIDE[col.hideBelow],
                        col.className,
                      )}
                    >
                      {col.cell(row, index)}
                    </td>
                  ))}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-text-tertiary">
                  {empty ?? 'Aucun résultat'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile: cards stack */}
      <div className="space-y-3 md:hidden">
        {hasRows ? (
          rows.map((row, index) =>
            mobileCardRender ? (
              <div
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'rounded-lg border border-border bg-surface p-3 shadow-xs',
                  onRowClick && 'cursor-pointer transition-colors hover:bg-primary-500/[0.04]',
                )}
              >
                {mobileCardRender(row)}
              </div>
            ) : (
              <div
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  'rounded-lg border border-border bg-surface p-3 shadow-xs',
                  onRowClick && 'cursor-pointer transition-colors hover:bg-primary-500/[0.04]',
                )}
              >
                <dl className="space-y-1.5">
                  {columns
                    .filter((c) => c.hideBelow !== 'sm' && c.hideBelow !== 'md' && c.hideBelow !== 'lg')
                    .map((col) => (
                      <div key={col.id} className="flex items-baseline justify-between gap-3">
                        <dt className="text-xs uppercase tracking-wide text-text-tertiary">
                          {col.mobileLabel ?? (typeof col.header === 'string' ? col.header : col.id)}
                        </dt>
                        <dd className="text-right text-sm text-text">{col.cell(row, index)}</dd>
                      </div>
                    ))}
                </dl>
              </div>
            ),
          )
        ) : (
          <div className="rounded-lg border border-dashed border-border bg-surface px-4 py-10 text-center text-sm text-text-tertiary">
            {empty ?? 'Aucun résultat'}
          </div>
        )}
      </div>
    </div>
  );
}

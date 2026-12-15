import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';

export interface KPIDelta {
  /** Percentage change as a number (e.g. 4.2 = "+4.2 %"). Negative for drops. */
  value: number;
  /** Override the displayed change label (e.g. "vs. 7 derniers jours"). */
  label?: string;
  /** When true, a negative delta is treated as good (e.g. "failures"). */
  invert?: boolean;
}

export type KPITone = 'primary' | 'secondary' | 'accent';

const TONE_CLASSES: Record<KPITone, string> = {
  primary: 'bg-primary-500/10 text-primary-600 dark:text-primary-300',
  secondary: 'bg-secondary-500/10 text-secondary-600 dark:text-secondary-300',
  accent: 'bg-accent-500/15 text-accent-700 dark:text-accent-300',
};

export interface KPICardProps {
  label: ReactNode;
  /** Already-formatted number/string (e.g. "1 248", "84 %", "32 min"). */
  value: ReactNode;
  icon?: ReactNode;
  /** Icon badge color. Rotate through the palette to break up a KPI row. */
  tone?: KPITone;
  delta?: KPIDelta | null;
  /** Right-aligned slot for a sparkline / micro-chart. */
  sparkline?: ReactNode;
  footnote?: ReactNode;
  className?: string;
}

export function KPICard({ label, value, icon, tone = 'primary', delta, sparkline, footnote, className }: KPICardProps) {
  const direction =
    delta === null || delta === undefined
      ? 'flat'
      : delta.value === 0
        ? 'flat'
        : delta.value > 0
          ? 'up'
          : 'down';

  const positive =
    direction === 'flat'
      ? null
      : delta?.invert
        ? direction === 'down'
        : direction === 'up';

  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-border/60 bg-surface p-4 shadow-xs',
        'transition-shadow duration-base ease-standard hover:shadow-sm',
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          {icon ? (
            <span
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-lg [&_svg]:h-4 [&_svg]:w-4',
                TONE_CLASSES[tone],
              )}
            >
              {icon}
            </span>
          ) : null}
          <span className="text-xs font-medium uppercase tracking-wide text-text-tertiary">{label}</span>
        </div>
        {delta ? (
          <span
            className={cn(
              'inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums',
              positive === true && 'bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-300',
              positive === false && 'bg-error-50 text-error-700 dark:bg-error-500/10 dark:text-error-300',
              positive === null && 'bg-surface-muted text-text-secondary',
            )}
          >
            {direction === 'up' ? (
              <ArrowUpRight aria-hidden="true" className="h-3 w-3" />
            ) : direction === 'down' ? (
              <ArrowDownRight aria-hidden="true" className="h-3 w-3" />
            ) : (
              <Minus aria-hidden="true" className="h-3 w-3" />
            )}
            {Math.abs(delta.value).toFixed(1)}%
          </span>
        ) : null}
      </div>

      <div className="flex items-end justify-between gap-3">
        <div className="text-3xl font-semibold tracking-tight text-text tabular-nums">{value}</div>
        {sparkline ? <div className="h-10 w-24 shrink-0">{sparkline}</div> : null}
      </div>

      {(footnote || delta?.label) && (
        <div className="text-xs text-text-tertiary">{footnote ?? delta?.label}</div>
      )}
    </div>
  );
}

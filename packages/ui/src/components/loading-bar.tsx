import { cn } from '../lib/cn';

export interface LoadingBarProps {
  /** When true, runs the indeterminate sweep. When false, hides cleanly. */
  active?: boolean;
  /** Override 0..100 to show determinate progress. */
  value?: number;
  className?: string;
}

// Thin Apple-style top progress bar. Pin it to the top of the layout via the
// `fixed top-0` modifier from the caller if you want a page-level indicator.
export function LoadingBar({ active = true, value, className }: LoadingBarProps) {
  const determinate = typeof value === 'number';
  return (
    <div
      role="progressbar"
      aria-hidden={!active}
      aria-valuenow={determinate ? Math.round(value!) : undefined}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn(
        'pointer-events-none relative h-0.5 w-full overflow-hidden bg-transparent',
        !active && 'opacity-0',
        className,
      )}
    >
      {determinate ? (
        <div
          className="h-full origin-left bg-primary-500 transition-[width] duration-base ease-standard"
          style={{ width: `${Math.min(100, Math.max(0, value!))}%` }}
        />
      ) : (
        <div className="h-full w-full bg-primary-500 origin-left animate-indeterminate" />
      )}
    </div>
  );
}

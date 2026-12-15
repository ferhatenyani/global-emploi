'use client';
import { useCallback, useId, useMemo, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '../lib/cn';

interface SingleProps {
  type?: 'single';
  value: number;
  onChange: (next: number) => void;
}

interface DualProps {
  type: 'dual';
  value: [number, number];
  onChange: (next: [number, number]) => void;
}

export type RangeSliderProps = (SingleProps | DualProps) & {
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  className?: string;
  formatValue?: (n: number) => string;
  'aria-label'?: string;
};

// Pointer-driven slider. Single and dual share track + handle styling so
// salary filters and any future numeric range use the same primitive.
export function RangeSlider(props: RangeSliderProps) {
  const { min, max, step = 1, disabled, className, formatValue, 'aria-label': ariaLabel } = props;
  const trackRef = useRef<HTMLDivElement>(null);
  const handleId = useId();

  const isDual = props.type === 'dual';
  const [low, high] = isDual ? props.value : [min, props.value];

  const positions = useMemo(() => {
    const lowPct = ((low - min) / (max - min)) * 100;
    const highPct = ((high - min) / (max - min)) * 100;
    return { lowPct, highPct };
  }, [low, high, min, max]);

  const clamp = (n: number) => Math.min(max, Math.max(min, Math.round(n / step) * step));

  const startDrag = useCallback(
    (which: 'low' | 'high') => (event: ReactPointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      const track = trackRef.current;
      if (!track) return;
      event.preventDefault();
      (event.target as HTMLElement).setPointerCapture?.(event.pointerId);

      const update = (clientX: number) => {
        const rect = track.getBoundingClientRect();
        const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const raw = min + ratio * (max - min);
        const next = clamp(raw);
        if (isDual) {
          const [lo, hi] = props.value;
          if (which === 'low') {
            props.onChange([Math.min(next, hi), hi]);
          } else {
            props.onChange([lo, Math.max(next, lo)]);
          }
        } else {
          (props as SingleProps).onChange(next);
        }
      };

      update(event.clientX);

      const onMove = (e: PointerEvent) => update(e.clientX);
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [disabled, isDual, min, max, step, props],
  );

  const handleClass = cn(
    'absolute top-1/2 -translate-x-1/2 -translate-y-1/2',
    'h-6 w-6 rounded-full bg-white border border-border-strong shadow-md ring-1 ring-black/5 dark:ring-black/25',
    'transition-[box-shadow] duration-fast ease-standard',
    'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
    disabled && 'cursor-not-allowed opacity-50',
  );

  const trackFillStyle: CSSProperties = isDual
    ? { left: `${positions.lowPct}%`, right: `${100 - positions.highPct}%` }
    : { left: 0, right: `${100 - positions.highPct}%` };

  return (
    <div className={cn('relative w-full select-none touch-none', className)}>
      <div
        ref={trackRef}
        className="relative h-1.5 w-full rounded-full bg-surface-muted border border-border"
      >
        <div
          aria-hidden="true"
          className="absolute h-full rounded-full bg-primary-500"
          style={trackFillStyle}
        />
        {isDual ? (
          <>
            <div
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-label={ariaLabel ? `${ariaLabel} minimum` : 'minimum'}
              aria-valuemin={min}
              aria-valuemax={high}
              aria-valuenow={low}
              aria-valuetext={formatValue?.(low)}
              onPointerDown={startDrag('low')}
              id={`${handleId}-low`}
              className={handleClass}
              style={{ left: `${positions.lowPct}%` }}
            />
            <div
              role="slider"
              tabIndex={disabled ? -1 : 0}
              aria-label={ariaLabel ? `${ariaLabel} maximum` : 'maximum'}
              aria-valuemin={low}
              aria-valuemax={max}
              aria-valuenow={high}
              aria-valuetext={formatValue?.(high)}
              onPointerDown={startDrag('high')}
              id={`${handleId}-high`}
              className={handleClass}
              style={{ left: `${positions.highPct}%` }}
            />
          </>
        ) : (
          <div
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={ariaLabel}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={high}
            aria-valuetext={formatValue?.(high)}
            onPointerDown={startDrag('high')}
            className={handleClass}
            style={{ left: `${positions.highPct}%` }}
          />
        )}
      </div>
    </div>
  );
}

'use client';

import { useId } from 'react';

/* ------------------------------------------------------------------ */
/* Sparkline (themed)                                                  */
/* ------------------------------------------------------------------ */
/**
 * Theme-driven sparkline used by the dashboard KPIs. The stroke colour
 * is inherited from `className` (Tailwind text-* utility) so it adapts
 * to dark mode and to the surrounding semantic context (success / info
 * / warning…).
 */

export interface SparklineThemedProps {
  data: number[];
  /** Tailwind text-color class controlling the stroke. */
  className?: string;
  width?: number;
  height?: number;
  /** Render a soft area fill below the stroke. */
  fill?: boolean;
}

export function SparklineThemed({
  data,
  className = 'text-primary-500',
  width = 96,
  height = 36,
  fill = true,
}: SparklineThemedProps) {
  const id = useId().replace(/:/g, '');
  if (data.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className={className}
        aria-hidden="true"
      >
        <line
          x1={4}
          x2={width - 4}
          y1={height / 2}
          y2={height / 2}
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          opacity={0.4}
        />
      </svg>
    );
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const pad = 3;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const points = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * innerW;
    const y = pad + innerH - ((v - min) / range) * innerH;
    return [x, y] as const;
  });
  const linePath = points
    .map(([x, y], i) => (i === 0 ? `M ${x.toFixed(2)} ${y.toFixed(2)}` : `L ${x.toFixed(2)} ${y.toFixed(2)}`))
    .join(' ');
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const areaPath =
    linePath + ` L ${last[0].toFixed(2)} ${height} L ${first[0].toFixed(2)} ${height} Z`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`spk-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.28" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill ? <path d={areaPath} fill={`url(#spk-${id})`} /> : null}
      <path
        d={linePath}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Sparkline (explicit color)                                          */
/* ------------------------------------------------------------------ */
/**
 * Sparkline variant that takes an explicit CSS colour. Used on the
 * Sources screen where each source carries its own status hue and we
 * need predictable rendering even outside the Tailwind theme tokens.
 */

export interface SparklineProps {
  values: number[];
  width?: number;
  height?: number;
  /** Stroke + fill base color (any CSS color). */
  color?: string;
  /** Adds a soft gradient fill under the line. */
  filled?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function Sparkline({
  values,
  width = 96,
  height = 36,
  color = 'rgb(var(--color-primary-500))',
  filled = true,
  className,
  ariaLabel,
}: SparklineProps) {
  if (!values.length) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className={className}
        aria-hidden="true"
      />
    );
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const stepX = values.length > 1 ? width / (values.length - 1) : width;
  const pad = 2;
  const innerH = height - pad * 2;

  const points = values.map((v, i) => {
    const x = i * stepX;
    const y = pad + innerH - ((v - min) / range) * innerH;
    return [x, y] as const;
  });

  const linePath = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`)
    .join(' ');

  const areaPath = `${linePath} L ${points[points.length - 1]![0].toFixed(2)} ${height} L 0 ${height} Z`;

  const gradientId = `spark-grad-${color.replace(/[^a-z0-9]/gi, '')}`;
  const last = points[points.length - 1]!;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={className}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
    >
      {filled ? (
        <>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={areaPath} fill={`url(#${gradientId})`} />
        </>
      ) : null}
      <path d={linePath} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2} fill={color} />
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Line chart (with axes)                                              */
/* ------------------------------------------------------------------ */

export interface LineChartPoint {
  date: string;
  value: number;
}
export interface LineChartProps {
  data: LineChartPoint[];
  height?: number;
  ariaLabel?: string;
}

export function LineChart({ data, height = 240, ariaLabel }: LineChartProps) {
  const id = useId().replace(/:/g, '');
  const width = 720;
  const padLeft = 40;
  const padRight = 12;
  const padTop = 12;
  const padBottom = 26;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  if (data.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center text-xs text-text-tertiary">
        Aucune donnée disponible
      </div>
    );
  }

  const values = data.map((d) => d.value);
  const maxRaw = Math.max(...values);
  const max = niceCeil(maxRaw);
  const min = 0;

  // Y ticks: 4 lines
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
    y: padTop + innerH - t * innerH,
    value: Math.round(min + t * (max - min)),
  }));

  const points = data.map((d, i) => {
    const x = padLeft + (i / (data.length - 1 || 1)) * innerW;
    const y = padTop + innerH - ((d.value - min) / (max - min || 1)) * innerH;
    return { x, y, ...d };
  });
  const linePath = points
    .map(({ x, y }, i) => (i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : `L ${x.toFixed(1)} ${y.toFixed(1)}`))
    .join(' ');
  const firstPt = points[0]!;
  const lastPt = points[points.length - 1]!;
  const areaPath =
    linePath +
    ` L ${lastPt.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${firstPt.x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  // X labels: every Nth point so we get ~6 labels
  const step = Math.max(1, Math.ceil(data.length / 6));

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      height={height}
      preserveAspectRatio="none"
      className="text-primary-500"
    >
      <defs>
        <linearGradient id={`line-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Gridlines + Y labels */}
      {ticks.map((t, i) => (
        <g key={i}>
          <line
            x1={padLeft}
            x2={width - padRight}
            y1={t.y}
            y2={t.y}
            stroke="rgb(var(--color-border))"
            strokeWidth={1}
            strokeDasharray={i === ticks.length - 1 ? '0' : '3 4'}
          />
          <text
            x={padLeft - 8}
            y={t.y}
            textAnchor="end"
            dominantBaseline="middle"
            className="fill-text-tertiary"
            style={{ fontSize: 10, fontVariantNumeric: 'tabular-nums' }}
          >
            {t.value}
          </text>
        </g>
      ))}

      {/* Area */}
      <path d={areaPath} fill={`url(#line-${id})`} />

      {/* Line */}
      <path
        d={linePath}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Last-point dot */}
      <g>
        <circle
          cx={lastPt.x}
          cy={lastPt.y}
          r={3.5}
          fill="rgb(var(--color-surface))"
          stroke="currentColor"
          strokeWidth={1.5}
        />
      </g>

      {/* X labels */}
      {points.map((p, i) =>
        i % step === 0 || i === points.length - 1 ? (
          <text
            key={i}
            x={p.x}
            y={height - 6}
            textAnchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}
            className="fill-text-tertiary"
            style={{ fontSize: 10, fontVariantNumeric: 'tabular-nums' }}
          >
            {p.date}
          </text>
        ) : null,
      )}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* Horizontal bar chart                                                */
/* ------------------------------------------------------------------ */

export interface HBarChartItem {
  label: string;
  value: number;
}
export interface HBarChartProps {
  data: HBarChartItem[];
  ariaLabel?: string;
}

export function HBarChart({ data, ariaLabel }: HBarChartProps) {
  if (data.length === 0) {
    return (
      <div className="flex h-[200px] items-center justify-center text-xs text-text-tertiary">
        Aucune donnée disponible
      </div>
    );
  }
  const max = Math.max(...data.map((d) => d.value)) || 1;
  return (
    <ul aria-label={ariaLabel} className="flex flex-col gap-2.5">
      {data.map((d) => {
        const pct = Math.max(2, Math.round((d.value / max) * 100));
        return (
          <li key={d.label} className="grid grid-cols-[7rem_1fr_3rem] items-center gap-3 sm:grid-cols-[9rem_1fr_3.5rem]">
            <span className="truncate text-xs text-text-secondary">{d.label}</span>
            <span className="relative h-2 overflow-hidden rounded-full bg-surface-muted">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-primary-500 to-primary-600"
                style={{ width: `${pct}%` }}
              />
            </span>
            <span className="text-right text-xs font-medium tabular-nums text-text">
              {d.value.toLocaleString('fr-FR')}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ */
/* Donut chart                                                         */
/* ------------------------------------------------------------------ */

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}
export interface DonutProps {
  segments: DonutSegment[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
  ariaLabel?: string;
}

export function Donut({
  segments,
  size = 160,
  thickness = 18,
  centerLabel,
  centerValue,
  ariaLabel,
}: DonutProps) {
  const total = segments.reduce((s, x) => s + x.value, 0) || 1;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const offsets = segments.map((_, i) =>
    segments.slice(0, i).reduce((s, x) => s + (x.value / total) * circumference, 0),
  );

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      className="-rotate-90"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke="rgb(var(--color-surface-muted))"
        strokeWidth={thickness}
      />
      {segments.map((seg, i) => {
        const len = (seg.value / total) * circumference;
        const dashArray = `${len} ${circumference - len}`;
        const dashOffset = -(offsets[i] ?? 0);
        return (
          <circle
            key={i}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={seg.color}
            strokeWidth={thickness}
            strokeDasharray={dashArray}
            strokeDashoffset={dashOffset}
            strokeLinecap="butt"
          />
        );
      })}
      {centerValue || centerLabel ? (
        <g className="rotate-90" style={{ transformOrigin: 'center' }}>
          {centerValue ? (
            <text
              x="50%"
              y="50%"
              textAnchor="middle"
              dominantBaseline="middle"
              dy="-4"
              className="fill-text font-semibold"
              style={{ fontSize: 22, fontVariantNumeric: 'tabular-nums' }}
            >
              {centerValue}
            </text>
          ) : null}
          {centerLabel ? (
            <text
              x="50%"
              y="50%"
              textAnchor="middle"
              dominantBaseline="middle"
              dy={centerValue ? '16' : '0'}
              className="fill-text-tertiary"
              style={{ fontSize: 10, letterSpacing: '0.06em', textTransform: 'uppercase' }}
            >
              {centerLabel}
            </text>
          ) : null}
        </g>
      ) : null}
    </svg>
  );
}

/* ------------------------------------------------------------------ */
/* helpers                                                              */
/* ------------------------------------------------------------------ */

function niceCeil(n: number): number {
  if (n <= 0) return 1;
  const pow = Math.pow(10, Math.floor(Math.log10(n)));
  const norm = n / pow;
  let nice: number;
  if (norm <= 1) nice = 1;
  else if (norm <= 2) nice = 2;
  else if (norm <= 5) nice = 5;
  else nice = 10;
  return nice * pow;
}

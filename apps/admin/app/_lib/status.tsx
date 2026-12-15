import type { SourceHealth, SourceName } from '@jobmarket/types';
import { Badge } from '@jobmarket/ui';
import { sourceHue, SOURCE_LABELS } from './source-meta';

export const SOURCE_STATUS_LABELS: Record<SourceHealth['status'], string> = {
  healthy: 'Sain',
  degraded: 'Dégradé',
  down: 'En panne',
  paused: 'En pause',
};

export function sourceStatusVariant(s: SourceHealth['status']): 'success' | 'warning' | 'error' | 'neutral' {
  switch (s) {
    case 'healthy':
      return 'success';
    case 'degraded':
      return 'warning';
    case 'down':
      return 'error';
    case 'paused':
    default:
      return 'neutral';
  }
}

export function SourceStatusBadge({ status }: { status: SourceHealth['status'] }) {
  return (
    <Badge variant={sourceStatusVariant(status)} size="md" dot>
      {SOURCE_STATUS_LABELS[status]}
    </Badge>
  );
}

/**
 * Compact, tinted source badge used inside dense tables. Carries a stable
 * per-source hue (source-meta) but adapts tint depth for dark mode so it
 * stays legible on every palette and theme.
 */
export function SourceBadge({ name }: { name: SourceName }) {
  const hue = sourceHue(name);
  const label = SOURCE_LABELS[name];
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium
        border-[hsl(var(--src-hue)_60%_86%)] bg-[hsl(var(--src-hue)_80%_96%)] text-[hsl(var(--src-hue)_55%_32%)]
        dark:border-[hsl(var(--src-hue)_40%_32%)] dark:bg-[hsl(var(--src-hue)_40%_22%)] dark:text-[hsl(var(--src-hue)_70%_78%)]"
      style={{ ['--src-hue' as string]: String(hue) }}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--src-hue)_60%_48%)] dark:bg-[hsl(var(--src-hue)_70%_60%)]"
      />
      {label}
    </span>
  );
}

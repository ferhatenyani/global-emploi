import type { SourceName } from '../types';

/**
 * Helpers for the per-source staleness windows (ARCHITECTURE.md §4f).
 *
 * The config states windows in DAYS (that is how an operator thinks about them);
 * `JobStore.expireStale` takes MILLISECONDS, matching its own `maxAgeMs`
 * parameter. Converting in one shared place keeps the two call sites — the
 * standalone sweep and the one at the end of `fetch:all` — from drifting apart.
 */
export type StaleWindowsMs = Readonly<Partial<Record<SourceName, number>>>;

export function staleOverridesMs(
  daysBySource: Readonly<Partial<Record<SourceName, number>>>,
): StaleWindowsMs {
  const out: Partial<Record<SourceName, number>> = {};
  for (const [source, days] of Object.entries(daysBySource)) {
    if (typeof days === 'number' && Number.isFinite(days) && days > 0) {
      out[source as SourceName] = days * 86_400_000;
    }
  }
  return out;
}

/**
 * Render the overrides for a log line, e.g. `, except job_bank=30d`. Empty when
 * there are none, so the ordinary message reads exactly as it always has.
 */
export function describeOverrides(overridesMsBySource: StaleWindowsMs): string {
  const parts = Object.entries(overridesMsBySource)
    .filter(([, ms]) => typeof ms === 'number')
    .map(([source, ms]) => `${source}=${Math.round((ms as number) / 86_400_000)}d`);
  return parts.length > 0 ? `, except ${parts.join(' ')}` : '';
}

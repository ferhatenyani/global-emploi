// Shared formatters for the admin back-office (French locale).
// Keep these tiny + dependency-free so any agent can reuse them in any
// screen without pulling in a date library.

const RELATIVE_TIME = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });

const UNITS: { unit: Intl.RelativeTimeFormatUnit; ms: number }[] = [
  { unit: 'year', ms: 365 * 24 * 3600 * 1000 },
  { unit: 'month', ms: 30 * 24 * 3600 * 1000 },
  { unit: 'week', ms: 7 * 24 * 3600 * 1000 },
  { unit: 'day', ms: 24 * 3600 * 1000 },
  { unit: 'hour', ms: 3600 * 1000 },
  { unit: 'minute', ms: 60 * 1000 },
];

/** "il y a 12 min", "il y a 3 j", "à l'instant". */
export function relativeFromNow(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  const diff = t - now;
  const abs = Math.abs(diff);
  if (abs < 45 * 1000) return "à l'instant";
  for (const { unit, ms } of UNITS) {
    if (abs >= ms || unit === 'minute') {
      const value = Math.round(diff / ms);
      return RELATIVE_TIME.format(value, unit);
    }
  }
  return RELATIVE_TIME.format(Math.round(diff / 60_000), 'minute');
}

/** "25 juin 2026 · 11:42" */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  const d = new Date(t);
  const date = d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `${date} · ${time}`;
}

/** "25 juin 2026" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '—';
  const d = new Date(t);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** "1 248" — locale grouping, never NaN. */
export function formatNumber(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return value.toLocaleString('fr-FR');
}

/** "55 000 – 80 000 €/an" or "—". */
export function formatSalary(opts: {
  min: number | null;
  max: number | null;
  currency: string | null;
  period: 'hour' | 'day' | 'week' | 'month' | 'year' | null;
}): string {
  const { min, max, currency, period } = opts;
  if (min == null && max == null) return '—';
  const cur = currency === 'EUR' ? '€' : currency === 'USD' ? '$' : currency === 'GBP' ? '£' : currency ?? '';
  const periodLabel: Record<NonNullable<typeof period>, string> = {
    hour: '/h',
    day: '/j',
    week: '/sem',
    month: '/mois',
    year: '/an',
  };
  const fmt = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 0 });
  const suffix = period ? periodLabel[period] : '';
  if (min != null && max != null && min !== max) return `${fmt(min)} – ${fmt(max)} ${cur}${suffix}`;
  return `${fmt(max ?? min ?? 0)} ${cur}${suffix}`;
}

/** "2 h 14 min" — for source last-run duration captions. */
export function formatDurationMs(ms: number | null | undefined): string {
  if (ms == null) return '—';
  if (ms < 1000) return `${ms} ms`;
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec} s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min < 60) return sec === 0 ? `${min} min` : `${min} min ${sec} s`;
  const hr = Math.floor(min / 60);
  const rem = min % 60;
  return rem === 0 ? `${hr} h` : `${hr} h ${rem} min`;
}

export function truncate(text: string, max = 80): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

/**
 * Guard an external URL before it is used as an `<a href>` or `window.open`
 * target. Returns the URL only when it uses a browser-navigable, non-scripting
 * scheme (http/https); otherwise null.
 *
 * `source_url` is third-party data with no scheme check in the canonical schema,
 * and React does NOT sanitize `href` — a `javascript:` URL from a source would
 * execute JS in the privileged admin origin. Treat every source link as hostile.
 */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  try {
    const { protocol } = new URL(trimmed);
    return protocol === 'http:' || protocol === 'https:' ? trimmed : null;
  } catch {
    return null;
  }
}

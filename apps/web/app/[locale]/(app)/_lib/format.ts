/**
 * Job-formatting helpers shared by the feed, detail and saved pages.
 * Lives in (app)/_lib because it's domain-specific to job listings and
 * shouldn't be promoted to a UI primitive.
 *
 * i18n note: label helpers (contract/remote/source) return the raw enum key
 * so call sites can translate via next-intl. Date/relative-time formatting is
 * expected to happen via next-intl's `useFormatter().relativeTime()` and
 * `dateTime()` at the call site — no more Intl.RelativeTimeFormat bound to
 * a single locale here.
 */
import type {
  ContractType,
  JobView,
  RemoteType,
  SalaryPeriod,
  SourceName,
} from '@jobmarket/types';

// Source display names stay in Latin script across all locales — brand names.
const SOURCE_LABELS: Record<SourceName, string> = {
  job_bank: 'Job Bank',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  remotive: 'Remotive',
  remoteok: 'RemoteOK',
  ats: 'ATS',
};

export function sourceLabel(name: SourceName): string {
  return SOURCE_LABELS[name];
}

export const SOURCE_OPTIONS: ReadonlyArray<{ value: SourceName }> = [
  { value: 'job_bank' },
  { value: 'jobicy' },
  { value: 'himalayas' },
  { value: 'arbeitnow' },
  { value: 'remotive' },
  { value: 'remoteok' },
  { value: 'ats' },
];

/**
 * Returns the raw contract enum key, or null if unset. Call sites should
 * translate via `t(\`filters.contract.${key}\`)`.
 */
export function contractKey(c: ContractType | null): ContractType | null {
  return c;
}

// Kept for back-compat with call sites that only need to know "is there a
// contract label to show?" — returns the key itself (translated at call site).
export function contractLabel(c: ContractType | null): ContractType | null {
  return c;
}

export const CONTRACT_OPTIONS: ReadonlyArray<{ value: ContractType }> = [
  { value: 'full_time' },
  { value: 'part_time' },
  { value: 'contract' },
  { value: 'internship' },
  { value: 'temporary' },
  { value: 'other' },
];

export function remoteKey(r: RemoteType | null): RemoteType | null {
  return r;
}

export function remoteLabel(r: RemoteType | null): RemoteType | null {
  return r;
}

const CURRENCY_SYMBOL: Record<string, string> = {
  EUR: '€',
  USD: '$',
  GBP: '£',
  CAD: 'CA$',
  CHF: 'CHF',
};

function currencySymbol(code: string | null): string {
  if (!code) return '€';
  return CURRENCY_SYMBOL[code.toUpperCase()] ?? code.toUpperCase();
}

/**
 * Format a single salary value. Digit grouping uses the caller-supplied
 * locale so 55000 → "55 000" (fr), "55,000" (en), "٥٥٬٠٠٠" (ar).
 */
function formatAmount(
  n: number,
  currency: string | null,
  locale: string,
  compact = false,
): string {
  const sym = currencySymbol(currency);
  if (compact && n >= 1000) {
    const k = n / 1000;
    const rounded = k >= 100 ? Math.round(k) : Math.round(k * 10) / 10;
    // Use locale-aware decimal separator.
    const numStr = rounded.toLocaleString(locale, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    });
    return `${numStr} k${sym}`;
  }
  return `${n.toLocaleString(locale)} ${sym}`;
}

export interface SalaryFormatOptions {
  compact?: boolean;
  /** BCP-47 locale for digit grouping. Defaults to fr-FR for back-compat. */
  locale?: string;
  /** Localized suffix like "/an", "/year", "/سنة". Prepended with a space. */
  periodSuffix?: string;
}

/** Build a display salary like "55 k€ – 80 k€ /an" or "55 000 € /an" when only one bound. */
export function formatSalaryRange(
  min: number | null,
  max: number | null,
  currency: string | null,
  period: SalaryPeriod | null,
  options: SalaryFormatOptions = {},
): string | null {
  if (min == null && max == null) return null;
  const compact = options.compact ?? true;
  const locale = options.locale ?? 'fr-FR';
  const suffix = options.periodSuffix ?? '';
  if (min != null && max != null && min !== max) {
    return `${formatAmount(min, currency, locale, compact)} – ${formatAmount(max, currency, locale, compact)}${suffix ? ` ${suffix}` : ''}`;
  }
  const v = (min ?? max)!;
  return `${formatAmount(v, currency, locale, compact)}${suffix ? ` ${suffix}` : ''}`;
}

/** Long-form for the detail page: full digits, no abbreviation. */
export function formatSalaryRangeFull(
  min: number | null,
  max: number | null,
  currency: string | null,
  period: SalaryPeriod | null,
  options: Omit<SalaryFormatOptions, 'compact'> = {},
): string | null {
  return formatSalaryRange(min, max, currency, period, { ...options, compact: false });
}

export interface LocationFormatOptions {
  /** Label to return when the job is remote and no city/region/country. */
  remoteLabel?: string;
  /** Label to return when no location info at all and job is not remote. */
  unknownLabel?: string;
}

/** Pretty location: "Paris, FR" or the remote/unknown fallbacks provided. */
export function formatLocation(job: JobView, options: LocationFormatOptions = {}): string {
  const { location, is_remote } = job;
  const parts = [location.city, location.region, location.country].filter(Boolean) as string[];
  if (parts.length === 0) {
    if (is_remote === 'remote') return options.remoteLabel ?? 'Remote';
    return options.unknownLabel ?? 'Unknown location';
  }
  return parts.slice(0, 2).join(', ');
}

/**
 * Convert an ISO date to a Date, or null if invalid. Caller then uses
 * next-intl's `format.relativeTime(date, now)` / `format.dateTime(date, …)`.
 */
export function toDate(iso: string | null): Date | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  return new Date(t);
}

/** Convert the canonical job description (plain text with \n) into paragraphs. */
export function paragraphsFromDescription(desc: string | null): string[] {
  if (!desc) return [];
  const trimmed = desc.trim();
  if (!trimmed) return [];
  // Split on blank lines; preserve single newlines as line breaks inside paragraphs.
  return trimmed.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
}

export function getCompanyInitials(company: string | null | undefined): string {
  if (!company) return '?';
  const parts = company.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? '').join('') || '?';
}

/**
 * Guard an external URL before it is used as an `<a href>` or `window.open`
 * target. Returns the URL only when it uses a browser-navigable, non-scripting
 * scheme (http/https); otherwise null.
 *
 * WHY: `source_url` is third-party data (CLAUDE.md: "never trust external
 * strings"), the canonical schema stores it as a bare string with no scheme
 * check, and React does NOT sanitize `href` — so a `javascript:`/`data:` URL
 * from a source would execute in-page. Mirrors the pipeline's `safeUrl()`
 * gate in src/notify/email.ts. Every apply link is treated as hostile.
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

/**
 * `rel` value for an outbound apply-link. CLAUDE.md: source compliance requires
 * a *dofollow* backlink for RemoteOK (their ToS) and *nofollow* for every other
 * source. We always keep `noopener noreferrer` for the standard target=_blank
 * hardening — the only knob is whether to add `nofollow` on top.
 */
export function externalLinkRel(sourceName: string | null | undefined): string {
  const base = 'noopener noreferrer';
  return sourceName === 'remoteok' ? base : `${base} nofollow`;
}

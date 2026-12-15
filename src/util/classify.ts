import type { RemoteType, SalaryPeriod } from '../types';

/**
 * Best-effort remote/hybrid detection from free text (title + description).
 * Conservative on purpose: returns null when there's no clear signal rather
 * than guessing. Sources with an explicit telework flag should set the value
 * directly instead of relying on this.
 */
export function detectRemote(...texts: Array<string | null | undefined>): RemoteType | null {
  const t = texts.filter(Boolean).join(' ').toLowerCase();
  if (!t) return null;
  if (/\bhybrid|hybride|télétravail partiel|partial remote\b/.test(t)) return 'hybrid';
  if (
    /\b(fully remote|100%\s*(remote|à distance|télétravail)|work from home|télétravail|en télétravail|remote work|teletravail)\b/.test(
      t,
    )
  ) {
    return 'remote';
  }
  if (/\bremote\b/.test(t)) return 'remote';
  return null;
}

/** Map a free-text/period word onto the canonical salary period enum. */
export function mapSalaryPeriod(raw: string | null | undefined): SalaryPeriod | null {
  if (!raw) return null;
  const t = raw.toLowerCase();
  if (/hour|horaire|heure|hourly|\/h\b/.test(t)) return 'hour';
  if (/year|annuel|annual|annually|\/an\b|yearly/.test(t)) return 'year';
  if (/month|mensuel|monthly|\/mois/.test(t)) return 'month';
  if (/week|hebdo|weekly|semaine/.test(t)) return 'week';
  if (/\bday|jour|daily|journalier\b/.test(t)) return 'day';
  return null;
}

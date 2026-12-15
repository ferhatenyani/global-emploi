/**
 * Parse a free-text salary string into a numeric range + currency.
 *
 * Used by sources that expose salary only as display text (Remotive "$80k - $100k",
 * Ashby "€76K – €185K • Offers Equity"). Deliberately CONSERVATIVE on two axes:
 *
 *  1. It only emits numbers when a currency is detected, so we never invent one.
 *  2. It only treats a number as a salary figure when that number is *anchored* to
 *     the currency — directly adjacent to a symbol/code, or range-linked to a number
 *     that is. Bare years ("2024"), ids ("#4521"), percentages ("15%") and stray
 *     retirement-plan mentions ("401k") are noise, not pay, and are dropped.
 *
 * The caller decides the period (these figures are treated as annual). Use
 * detectSalaryPeriod (below) to read the period word out of the same text.
 */

import type { SalaryPeriod } from '../types';

const CURRENCY_SYMBOL: Array<[string, string]> = [
  ['$', 'USD'],
  ['€', 'EUR'],
  ['£', 'GBP'],
];

/** ISO codes we accept written-out (e.g. "USD 90,000", "CAD 70k"). */
const CURRENCY_CODE = /\b(USD|EUR|GBP|CAD|AUD)\b/i;

/**
 * Sane ANNUAL bounds, in whole currency units. Anything outside this window is an
 * artifact (a stray id, a year, a magnitude that slipped through) rather than a real
 * salary, so we drop it rather than let it persist.
 */
const MIN_ANNUAL = 1_000;
const MAX_ANNUAL = 10_000_000;

export interface MoneyRange {
  min: number | null;
  max: number | null;
  currency: string | null;
}

interface NumToken {
  value: number; // numeric value, with the k/K thousands suffix already applied
  start: number;
  end: number;
  currencyAdjacent: boolean;
  tainted: boolean; // a year / id / percentage — never a salary figure on its own
}

// A number, optionally carrying a thousands suffix. Commas are thousands separators;
// a single trailing ".\d+" is a decimal. The k/K must be attached (no space) so we
// don't swallow a stray "K" from a following word.
const NUMBER_RE = /\d[\d,]*(?:\.\d+)?[kK]?/g;

// The glue allowed between two numbers for them to read as one range, e.g.
// "90,000 - 120,000", "80k–100k", "$80k to $100k", "70k/90k". A currency symbol on
// the far side is fine; anything else (", ", " base, ", " (req #") breaks the link.
const RANGE_JOIN_RE = /^\s*[$€£]?\s*(?:-|–|—|\/|to)\s*[$€£]?\s*$/i;

// A currency symbol/code immediately BEFORE a number anchors it ("$80k", "USD 90,000").
const CURRENCY_BEFORE_RE = /(?:[$€£]|\b(?:USD|EUR|GBP|CAD|AUD))\s*$/i;
// A currency immediately AFTER a number anchors it ("90,000 EUR"). The negative
// lookahead stops us from claiming the *next* number's currency: in "2024 $80k" the
// "$" belongs to 80k, not to the year, so a digit after the symbol disqualifies it.
const CURRENCY_AFTER_RE = /^\s*(?:[$€£]|(?:USD|EUR|GBP|CAD|AUD)\b)(?!\s*\d)/i;
// An id/reference tag right before a number ("#4521", "req #4521", "ref 88").
const ID_TAG_BEFORE_RE = /(?:#|\b(?:req|ref|id)\.?\s*#?)\s*$/i;

export function parseMoneyRange(raw: string | null | undefined): MoneyRange {
  const none: MoneyRange = { min: null, max: null, currency: null };
  const text = (raw ?? '').trim();
  if (!text) return none;

  // 1. Currency detection — symbol first, then a written-out ISO code. No currency
  //    means we refuse to guess, so we never invent one.
  let currency: string | null = null;
  for (const [sym, code] of CURRENCY_SYMBOL) {
    if (text.includes(sym)) {
      currency = code;
      break;
    }
  }
  if (!currency) {
    const m = text.match(CURRENCY_CODE);
    if (m) currency = m[1]!.toUpperCase();
  }
  if (!currency) return none;

  // 2. Collect every number with the context that decides whether it is a real
  //    salary figure (currency-anchored) or noise (a year, an id, a percentage).
  const tokens: NumToken[] = [];
  for (const m of text.matchAll(NUMBER_RE)) {
    const rawNum = m[0];
    const start = m.index!;
    const end = start + rawNum.length;

    const hasK = /[kK]$/.test(rawNum);
    let value = Number(rawNum.replace(/[,kK]/g, ''));
    if (!Number.isFinite(value)) continue;
    if (hasK) value *= 1000;

    const before = text.slice(Math.max(0, start - 16), start);
    const after = text.slice(end, end + 8);

    const currencyAdjacent = CURRENCY_BEFORE_RE.test(before) || CURRENCY_AFTER_RE.test(after);

    // A bare 4-digit number in the calendar range is a year, not a salary — unless a
    // currency is stuck to it.
    const yearLike =
      !hasK && /^\d{4}$/.test(rawNum) && value >= 1900 && value <= 2099 && !currencyAdjacent;
    const idTagged = ID_TAG_BEFORE_RE.test(before);
    const percentage = /^\s*%/.test(after);

    tokens.push({
      value,
      start,
      end,
      currencyAdjacent,
      tainted: yearLike || idTagged || percentage,
    });
  }

  // 3. Qualify tokens. Seed with the currency-anchored ones, then let qualification
  //    flow across range joiners: in "90,000 - 120,000" the 120,000 carries no
  //    currency of its own but is glued to one that does. Tainted tokens never
  //    qualify and never pass qualification along.
  const qualified = tokens.map((t) => t.currencyAdjacent && !t.tainted);
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < tokens.length; i++) {
      if (qualified[i] || tokens[i]!.tainted) continue;
      const linkedLeft =
        i > 0 && qualified[i - 1]! && isRangeJoin(text, tokens[i - 1]!, tokens[i]!);
      const linkedRight =
        i < tokens.length - 1 && qualified[i + 1]! && isRangeJoin(text, tokens[i]!, tokens[i + 1]!);
      if (linkedLeft || linkedRight) {
        qualified[i] = true;
        changed = true;
      }
    }
  }

  // 4. Keep only qualified figures within sane annual bounds, then order them. Bounds
  //    filtering before ordering means a stray artifact can never become min or max.
  const values = tokens
    .filter((_, i) => qualified[i])
    .map((t) => t.value)
    .filter((v) => v >= MIN_ANNUAL && v <= MAX_ANNUAL);

  if (values.length === 0) return none;

  // Order is canonical: swap-by-construction so "$100k - $80k" still reads low→high,
  // and a lone figure collapses to min === max (the original single-value behavior).
  return { min: Math.min(...values), max: Math.max(...values), currency };
}

/** True when the text between two adjacent numbers is nothing but range glue. */
function isRangeJoin(text: string, left: NumToken, right: NumToken): boolean {
  return RANGE_JOIN_RE.test(text.slice(left.end, right.start));
}

/**
 * Detect the pay PERIOD from a free-text salary string. parseMoneyRange reads only
 * the figures + currency (it treats them as annual and leaves the period to the
 * caller); this reads the period word so a source can store "$4,000/month" as
 * MONTHLY instead of silently annualizing it (a 12× under-report). Returns null
 * when no period word is present — the caller decides the fallback. Checks the more
 * granular periods first; the words are mutually exclusive, so first match wins.
 */
export function detectSalaryPeriod(raw: string | null | undefined): SalaryPeriod | null {
  const text = (raw ?? '').toLowerCase();
  if (!text) return null;
  if (/\/hr\b|\/hour\b|\/h\b|\bper\s*hour\b|\bhourly\b/.test(text)) return 'hour';
  if (/\/day\b|\/d\b|\bper\s*day\b|\bdaily\b/.test(text)) return 'day';
  if (/\/wk\b|\/week\b|\bper\s*week\b|\bweekly\b/.test(text)) return 'week';
  if (/\/mo\b|\/month\b|\bper\s*month\b|\bmonthly\b/.test(text)) return 'month';
  if (/\/yr\b|\/year\b|\bper\s*(?:year|annum)\b|\bannual(?:ly)?\b|\byearly\b|\bp\.\s?a\.?/.test(text))
    return 'year';
  return null;
}

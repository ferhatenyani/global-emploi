import type { CanonicalJob, Eligibility, JobLocation, SalaryPeriod } from '../../types';
import { makeFingerprint } from '../../util/fingerprint';
import { detectSalaryPeriod } from '../../util/salary';
import type { JobBankFeedEntry } from './types';

const SOURCE = 'job_bank' as const;

/** Canada's provinces/territories. A code outside this set is not a province. */
const PROVINCE_CODES = new Set([
  'AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT',
]);

/**
 * Candidate eligibility for every posting in this feed.
 *
 * The `fglo=1` view is Job Bank's own filter for employers who accept applicants
 * "with or without a valid Canadian work permit" — a per-posting, employer-made
 * declaration, which is a stronger signal than the company-level `visaSponsor`
 * assertions the ATS source relies on (§4c). It maps to `visa: 'sponsored'`, and
 * because these roles are worked in Canada, §4d's destination gate then judges
 * them on `location.country = 'CA'` — an AUDIENCE_SPONSOR_COUNTRIES member.
 *
 * What it is NOT: a promise that an LMIA has been approved. It says the employer
 * will consider a foreign candidate, not that the permit is granted. `raw`
 * records exactly which signal fired so the claim stays auditable.
 */
const FOREIGN_CANDIDATE_ELIGIBILITY: Eligibility = Object.freeze({
  worldwide: false,
  regions: [],
  countries: [],
  timezones: null,
  visa: 'sponsored',
  raw: 'jobbank:fglo=1 — employer accepts candidates with or without a valid Canadian work permit',
});

/**
 * Normalize one Atom entry into a CanonicalJob.
 *
 * The feed carries title, employer, location, salary, posting date and the
 * canonical URL — everything except the job description and the telework flag,
 * both of which live only on the posting page. We deliberately do NOT fetch one
 * page per posting: that would be ~75 extra requests per run at a 5s crawl
 * delay, for a description we would then have to strip anyway. So `is_remote`
 * stays null (honestly unknown) rather than being guessed from a job title.
 */
export function normalizeJobBank(entry: JobBankFeedEntry): CanonicalJob {
  const externalId = entry.jobNumber.trim();
  if (!externalId) throw new Error('Job Bank entry has no job number');

  const { city, region } = parseLocation(entry.locationLabel);
  const salary = parseJobBankSalary(entry.salaryLabel);

  const location: JobLocation = {
    city,
    region,
    country: 'CA', // Job Bank lists Canadian vacancies only — true by construction
    lat: null,
    lng: null,
  };

  return {
    title: entry.title ?? '(untitled)',
    company: entry.employer,
    location,
    contract_type: null, // not in the feed (the posting page has it)
    is_remote: null, // see the note above — not in the feed, never guessed
    eligibility: FOREIGN_CANDIDATE_ELIGIBILITY,
    salary_min: salary.min,
    salary_max: salary.max,
    salary_currency: salary.currency,
    salary_period: salary.period,
    category: null, // NOC is not in the feed
    language: 'en', // the English feed; see feed.ts on the French endpoint
    posted_date: parseUpdated(entry.updated),
    source_name: SOURCE,
    source_external_id: externalId,
    // The feed's own canonical link. Job Bank's partner terms require a direct
    // link back for every posting, and this is it — never synthesize a URL here
    // (the retired open-data route did, and every one of those 410s).
    source_url: entry.url,
    description: buildDescription(entry),
    raw_json: entry,
    fingerprint: makeFingerprint(SOURCE, externalId),
  };
}

/** "Bedford (NS)" → city + province code. Anything else degrades to a bare city. */
function parseLocation(label: string | null): { city: string | null; region: string | null } {
  if (!label) return { city: null, region: null };
  const m = /^(.*?)\s*\(([A-Za-z]{2})\)\s*$/.exec(label);
  if (!m) return { city: label, region: null };
  const code = (m[2] ?? '').toUpperCase();
  // An unrecognized code means we misread the label — keep it as part of the
  // city rather than storing a bogus province.
  if (!PROVINCE_CODES.has(code)) return { city: label, region: null };
  const city = (m[1] ?? '').trim();
  return { city: city || null, region: code };
}

export interface JobBankSalary {
  min: number | null;
  max: number | null;
  currency: string | null;
  period: SalaryPeriod | null;
}

const NO_SALARY: JobBankSalary = { min: null, max: null, currency: null, period: null };

/** "$18.00" / "$35,360.00" — Job Bank always prefixes the figure with a symbol. */
const AMOUNT_RE = /\$\s*(\d[\d,]*(?:\.\d+)?)/g;

/**
 * Parse Job Bank's salary label.
 *
 * A dedicated parser rather than `util/salary.parseMoneyRange`, for two reasons
 * specific to this source: that helper reads a bare `$` as **USD** (wrong here —
 * Job Bank quotes Canadian dollars), and it enforces sane *annual* bounds, which
 * would discard a legitimate "$30.00 hourly". The format here is machine-
 * generated and narrow, so an exact reader is both simpler and safer. The period
 * word still goes through the shared `detectSalaryPeriod`.
 *
 * When the period word is present but outside our vocabulary — "biweekly", which
 * `SALARY_PERIODS` has no token for — the whole salary is dropped rather than
 * stored period-less. "2,000.00" with no period reads as monthly or annual to
 * whoever sees it, and a wrong number in front of a candidate is worse than none.
 */
export function parseJobBankSalary(label: string | null): JobBankSalary {
  if (!label) return NO_SALARY;

  const period = detectSalaryPeriod(label);
  if (!period) return NO_SALARY; // unmappable ("biweekly") or absent — see above

  const amounts: number[] = [];
  for (const m of label.matchAll(AMOUNT_RE)) {
    const value = Number((m[1] ?? '').replace(/,/g, ''));
    if (Number.isFinite(value) && value > 0) amounts.push(value);
  }
  if (amounts.length === 0) return NO_SALARY;

  const [min, second] = amounts;
  // Only an ascending pair is a range. Anything else (a third figure, an
  // inverted pair) means we misread the label, so keep the first figure only.
  const max = second !== undefined && amounts.length === 2 && second >= (min ?? 0) ? second : null;
  return { min: min ?? null, max, currency: 'CAD', period };
}

/** The feed's `<updated>` is already ISO-8601 UTC; re-serialize to prove it parses. */
function parseUpdated(updated: string | null): string | null {
  if (!updated) return null;
  const t = Date.parse(updated);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * The feed has no description field, so compose one from the fields it does
 * carry — formatting, not fabrication (the same stance the retired open-data
 * normalizer took). The full description lives on the linked posting page.
 */
function buildDescription(entry: JobBankFeedEntry): string | null {
  const parts: string[] = [];
  if (entry.employer) parts.push(`Employer: ${entry.employer}.`);
  if (entry.locationLabel) parts.push(`Location: ${entry.locationLabel}.`);
  if (entry.salaryLabel) parts.push(`Salary: ${entry.salaryLabel}.`);
  return parts.length > 0 ? parts.join(' ') : null;
}

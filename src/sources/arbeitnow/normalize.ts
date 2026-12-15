import type { CanonicalJob, ContractType, Eligibility } from '../../types';
import { makeFingerprint } from '../../util/fingerprint';
import { stripHtml } from '../../util/html';
import { detectRemote } from '../../util/classify';
import { resolveJobCountry } from '../../location';
import type { ArbeitnowJob } from './types';
import type { ArbeitnowFilter } from './client';

const SOURCE = 'arbeitnow' as const;

/**
 * Eligibility is derived from WHICH server-side filter surfaced this job, not
 * from the row (the payload has no visa/region field):
 *  - 'visa_sponsorship' → the employer sponsors a work visa, so an applicant from
 *    anywhere may take it: worldwide + visa 'sponsored' (⇒ eligible, even on-site).
 *  - 'remote'           → remote role, no work visa needed (visa 'not_required'),
 *    but this is a Germany/EU board with no per-job candidate-region signal, so we
 *    do NOT claim worldwide — it stays 'unknown' (kept, never wrongly judged).
 *
 * ⚠ This keys off the FILTER; `is_remote` below keys off the row's own `remote`
 * flag. They are INDEPENDENT axes, and the ?visa_sponsorship=true view does
 * return remote:true rows, so 'sponsored' + 'remote' is a real output of this
 * normalizer — both facts are true of such a job and both are kept. It is
 * evaluateEligibility that must not then judge a remote row by its employer's
 * country, and it doesn't (`requiresRelocation`, ARCHITECTURE.md §4d). Do not
 * "fix" this by suppressing one of the two facts.
 */
function eligibilityFor(filter: ArbeitnowFilter): Eligibility {
  if (filter === 'visa_sponsorship') {
    return {
      worldwide: true,
      regions: [],
      countries: [],
      timezones: null,
      visa: 'sponsored',
      raw: 'arbeitnow:visa_sponsorship=true',
    };
  }
  return {
    worldwide: false,
    regions: [],
    countries: [],
    timezones: null,
    visa: 'not_required',
    raw: 'arbeitnow:remote=true',
  };
}

/**
 * Arbeitnow's job_types is a free-text array mixing employment type with other
 * tags (e.g. ["Full-time permanent", "experienced"]). Scan the whole array for
 * the first recognizable employment-type signal.
 */
function mapContract(jobTypes?: string[]): ContractType | null {
  if (!jobTypes || jobTypes.length === 0) return null;
  const t = jobTypes.join(' ').toLowerCase();
  if (/full[\s-]?time/.test(t)) return 'full_time';
  if (/part[\s-]?time/.test(t)) return 'part_time';
  if (/intern(ship)?/.test(t)) return 'internship';
  if (/freelance|contract/.test(t)) return 'contract';
  if (/temporary|temp\b|fixed[\s-]?term/.test(t)) return 'temporary';
  return 'other';
}

/** Arbeitnow timestamps are Unix seconds. */
function toIso(seconds?: number): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000).toISOString();
}

export function normalizeArbeitnow(job: ArbeitnowJob, filter: ArbeitnowFilter): CanonicalJob {
  const externalId = job.slug;
  const loc = (job.location ?? '').trim();
  // "Remote" as a location string isn't a city.
  const city = loc && loc.toLowerCase() !== 'remote' ? loc : null;

  // Arbeitnow gives an explicit remote flag; fall back to text only to upgrade
  // a non-remote listing to hybrid/on_site when the flag is false.
  const isRemote = job.remote
    ? 'remote'
    : detectRemote(job.title, job.description) ?? 'on_site';

  return {
    title: (job.title ?? '').trim() || '(untitled)',
    company: job.company_name?.trim() || null,
    location: {
      city,
      region: null,
      // Resolved from the same free-text label via the curated gazetteer
      // (src/location/). Previously hardcoded null with the note "not reliably
      // derivable from a city name" — that is now exactly what the gazetteer
      // does, honestly returning null for labels that name no place. The
      // visa-sponsored destination gate (ARCHITECTURE.md §4d) reads this field,
      // and this board's ?visa_sponsorship=true view is one of its two inputs.
      country: resolveJobCountry(loc),
      lat: null,
      lng: null,
    },
    contract_type: mapContract(job.job_types),
    is_remote: isRemote,
    // Eligibility from the server-side filter that surfaced this row (see above).
    eligibility: eligibilityFor(filter),
    salary_min: null, // Arbeitnow does not expose salary.
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    category: stripHtml(job.tags?.[0]) || null,
    language: null, // listings are a mix of German and English — left unknown.
    posted_date: toIso(job.created_at),
    source_name: SOURCE,
    source_external_id: externalId,
    source_url: job.url ?? null,
    description: stripHtml(job.description),
    raw_json: job,
    fingerprint: makeFingerprint(SOURCE, externalId),
  };
}

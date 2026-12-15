import type { CanonicalJob, ContractType } from '../../types';
import { makeFingerprint } from '../../util/fingerprint';
import { buildRemoteBoardEligibility } from '../../eligibility';
import { mapSalaryPeriod } from '../../util/classify';
import { stripHtml } from '../../util/html';
import type { HimalayasJob } from './types';

const SOURCE = 'himalayas' as const;

function mapContract(employmentType?: string): ContractType | null {
  if (!employmentType) return null;
  const t = employmentType.toLowerCase().replace(/[\s_-]/g, '');
  if (t === 'fulltime') return 'full_time';
  if (t === 'parttime') return 'part_time';
  if (t === 'contract' || t === 'freelance') return 'contract';
  if (t === 'internship') return 'internship';
  if (t === 'temporary') return 'temporary';
  return 'other';
}

function toNumber(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/**
 * Resolve the company name, guarding against the API's limit=20 placeholder
 * ("name"). Falls back to the always-real companySlug, de-slugified.
 */
function resolveCompany(job: HimalayasJob): string | null {
  const name = job.companyName?.trim();
  if (name && name.toLowerCase() !== 'name') return name;
  const slug = job.companySlug?.trim();
  if (!slug) return null;
  return slug.replace(/-+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Himalayas timestamps are Unix seconds. */
function toIso(seconds?: number): string | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000).toISOString();
}

export function normalizeHimalayas(job: HimalayasJob): CanonicalJob {
  const externalId = job.guid;

  const salaryMin = toNumber(job.minSalary);
  const salaryMax = toNumber(job.maxSalary);
  const hasSalary = salaryMin !== null || salaryMax !== null;

  return {
    title: (job.title ?? '').trim() || '(untitled)',
    company: resolveCompany(job),
    // Remote board: no physical work location. locationRestrictions is a
    // CANDIDATE restriction, captured in `eligibility` below — not a job location.
    location: { city: null, region: null, country: null, lat: null, lng: null },
    contract_type: mapContract(job.employmentType),
    // Himalayas is a remote-only board — every listing is remote by definition.
    is_remote: 'remote',
    // Capture the FULL restriction list (previously only [0] survived) plus the
    // timezone restrictions — both feed the audience decision.
    eligibility: buildRemoteBoardEligibility(job.locationRestrictions ?? [], job.timezoneRestrictions),
    salary_min: salaryMin,
    salary_max: salaryMax,
    salary_currency: hasSalary ? job.currency?.trim() || null : null,
    // Himalayas provides an explicit period ("annual"); default to year.
    salary_period: hasSalary ? mapSalaryPeriod(job.salaryPeriod) ?? 'year' : null,
    category: stripHtml(job.categories?.[0]) || null,
    language: 'en', // Himalayas listings are English.
    posted_date: toIso(job.pubDate),
    source_name: SOURCE,
    source_external_id: externalId,
    source_url: job.applicationLink ?? job.guid,
    description: stripHtml(job.description) ?? (job.excerpt?.trim() || null),
    raw_json: job,
    fingerprint: makeFingerprint(SOURCE, externalId),
  };
}

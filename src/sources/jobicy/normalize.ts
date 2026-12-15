import type { CanonicalJob, ContractType } from '../../types';
import { makeFingerprint } from '../../util/fingerprint';
import { buildRemoteBoardEligibility } from '../../eligibility';
import { stripHtml } from '../../util/html';
import type { JobicyJob } from './types';

const SOURCE = 'jobicy' as const;

function mapContract(types?: string[]): ContractType | null {
  const first = types?.[0];
  if (!first) return null;
  const t = first.toLowerCase().replace(/[\s_-]/g, '');
  if (t === 'fulltime') return 'full_time';
  if (t === 'parttime') return 'part_time';
  if (t === 'contract' || t === 'freelance') return 'contract';
  if (t === 'internship') return 'internship';
  if (t === 'temporary') return 'temporary';
  return 'other';
}

/** Salary fields may arrive as numbers or numeric strings; coerce to a finite number or null. */
function toNumber(value: number | string | undefined): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normalizeJobicy(job: JobicyJob): CanonicalJob {
  const externalId = String(job.id);

  const salaryMin = toNumber(job.annualSalaryMin);
  const salaryMax = toNumber(job.annualSalaryMax);
  const hasSalary = salaryMin !== null || salaryMax !== null;

  return {
    title: (job.jobTitle ?? '').trim() || '(untitled)',
    company: job.companyName?.trim() || null,
    // Remote board: no physical work location. jobGeo is a CANDIDATE restriction
    // (region or country, sometimes comma-joined) → eligibility below.
    location: { city: null, region: null, country: null, lat: null, lng: null },
    contract_type: mapContract(job.jobType),
    // Jobicy is a remote-only board — every listing is remote by definition.
    is_remote: 'remote',
    // jobGeo may be comma-joined ("APAC, Australia"); the builder splits + maps it.
    eligibility: buildRemoteBoardEligibility([job.jobGeo]),
    salary_min: salaryMin,
    salary_max: salaryMax,
    // Jobicy salary fields are explicitly annual (annualSalaryMin/Max).
    salary_currency: hasSalary ? job.salaryCurrency?.trim() || null : null,
    salary_period: hasSalary ? 'year' : null,
    // Industry labels can carry HTML entities (e.g. "Product &amp; Operations").
    category: stripHtml(job.jobIndustry?.[0]) || null,
    language: 'en', // Jobicy listings are English.
    posted_date: toIso(job.pubDate),
    source_name: SOURCE,
    source_external_id: externalId,
    source_url: job.url ?? null,
    description: stripHtml(job.jobDescription) ?? (job.jobExcerpt?.trim() || null),
    raw_json: job,
    fingerprint: makeFingerprint(SOURCE, externalId),
  };
}

function toIso(value?: string): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

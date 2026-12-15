import type { CanonicalJob, ContractType } from '../../types';
import { makeFingerprint } from '../../util/fingerprint';
import { buildRemoteBoardEligibility } from '../../eligibility';
import { detectSalaryPeriod, parseMoneyRange } from '../../util/salary';
import { stripHtml } from '../../util/html';
import type { RemotiveJob } from './types';

const SOURCE = 'remotive' as const;

function mapContract(jobType?: string): ContractType | null {
  if (!jobType) return null;
  const t = jobType.toLowerCase().replace(/[\s-]/g, '_');
  if (t === 'full_time') return 'full_time';
  if (t === 'part_time') return 'part_time';
  if (t === 'contract' || t === 'freelance') return 'contract';
  if (t === 'internship') return 'internship';
  if (t === 'temporary') return 'temporary';
  return 'other';
}

/** Remotive publication_date has no timezone designator; pin it to UTC. */
function toIso(value?: string): string | null {
  if (!value) return null;
  const withTz = /[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`;
  const t = Date.parse(withTz);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export function normalizeRemotive(job: RemotiveJob): CanonicalJob {
  const externalId = String(job.id);

  const salary = parseMoneyRange(job.salary);
  const hasSalary = salary.min !== null;

  return {
    title: (job.title ?? '').trim() || '(untitled)',
    company: job.company_name?.trim() || null,
    // Remote board: no physical work location. candidate_required_location is a
    // CANDIDATE restriction, not a job location — it lives in `eligibility` below.
    location: { city: null, region: null, country: null, lat: null, lng: null },
    contract_type: mapContract(job.job_type),
    // Remotive is a remote-only board — every listing is remote by definition.
    is_remote: 'remote',
    // candidate_required_location may be a comma-joined list ("USA, Canada");
    // the builder splits + maps it (empty/Worldwide ⇒ worldwide).
    eligibility: buildRemoteBoardEligibility([job.candidate_required_location]),
    salary_min: salary.min,
    salary_max: salary.max,
    salary_currency: salary.currency,
    // Read the period from the salary text ("$4,000/month" → month); annual fallback
    // only when the string names no period, so monthly pay isn't stored 12× too low.
    salary_period: hasSalary ? (detectSalaryPeriod(job.salary) ?? 'year') : null,
    category: job.category?.trim() || null,
    language: 'en',
    posted_date: toIso(job.publication_date),
    source_name: SOURCE,
    source_external_id: externalId,
    source_url: job.url ?? null,
    description: stripHtml(job.description),
    raw_json: job,
    fingerprint: makeFingerprint(SOURCE, externalId),
  };
}

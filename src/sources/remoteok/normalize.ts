import type { CanonicalJob, ContractType } from '../../types';
import { makeFingerprint } from '../../util/fingerprint';
import { buildRemoteBoardEligibility } from '../../eligibility';
import { stripHtml } from '../../util/html';
import type { RemoteOKJob } from './types';

const SOURCE = 'remoteok' as const;

function mapContract(tags?: string[]): ContractType | null {
  if (!tags || tags.length === 0) return null;
  const t = tags.join(' ').toLowerCase();
  if (/full[\s-]?time/.test(t)) return 'full_time';
  if (/part[\s-]?time/.test(t)) return 'part_time';
  if (/intern(ship)?/.test(t)) return 'internship';
  if (/contract|freelance|temporary/.test(t)) return 'contract';
  return null;
}

function toNumber(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

/** Prefer the reliable Unix-seconds epoch; fall back to the ISO date string. */
function toIso(epoch?: number, date?: string): string | null {
  if (typeof epoch === 'number' && Number.isFinite(epoch) && epoch > 0) {
    return new Date(epoch * 1000).toISOString();
  }
  if (date) {
    const t = Date.parse(date);
    if (Number.isFinite(t)) return new Date(t).toISOString();
  }
  return null;
}

export function normalizeRemoteOK(job: RemoteOKJob): CanonicalJob {
  const externalId = String(job.id);
  // Strip regional-indicator (flag) emoji that RemoteOK prefixes to locations.
  const loc = (job.location ?? '').replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '').trim();

  const salaryMin = toNumber(job.salary_min);
  const salaryMax = toNumber(job.salary_max);
  const hasSalary = salaryMin !== null || salaryMax !== null;

  return {
    title: (job.position ?? '').trim() || '(untitled)',
    company: job.company?.trim() || null,
    // Remote board: no physical work location. RemoteOK's `location` is a
    // candidate restriction (often "City, Region, Country") → eligibility below.
    location: { city: null, region: null, country: null, lat: null, lng: null },
    contract_type: mapContract(job.tags),
    // RemoteOK is a remote-only board — every listing is remote by definition.
    is_remote: 'remote',
    // The builder splits the "City, …, Country" string and maps the country part;
    // empty/Worldwide/Remote ⇒ worldwide. Unmappable city-only strings ⇒ unknown.
    eligibility: buildRemoteBoardEligibility([loc]),
    salary_min: salaryMin,
    salary_max: salaryMax,
    // RemoteOK salaries are USD annual figures.
    salary_currency: hasSalary ? 'USD' : null,
    salary_period: hasSalary ? 'year' : null,
    category: job.tags?.[0]?.trim() || null,
    language: 'en',
    posted_date: toIso(job.epoch, job.date),
    source_name: SOURCE,
    source_external_id: externalId,
    source_url: job.url ?? job.apply_url ?? null,
    description: stripHtml(job.description),
    raw_json: job,
    fingerprint: makeFingerprint(SOURCE, externalId),
  };
}

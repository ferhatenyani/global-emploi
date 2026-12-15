import type { CanonicalJob, RemoteType } from '../../../types';
import { makeFingerprint } from '../../../util/fingerprint';
import { detectRemote, mapSalaryPeriod } from '../../../util/classify';
import { parseMoneyRange } from '../../../util/salary';
import { stripHtml } from '../../../util/html';
import { getJson } from '../../../util/http';
import { createLogger } from '../../../util/logger';
import type { RateLimiter } from '../../../util/throttle';
import { normalizeRows } from '../../normalizeRows';
import { atsLocation, buildAtsEligibility, deslug, isRemoteLabel, isoFromString, mapEmployment, mapWorkplace } from '../shared';
import type { AshbyJob, AshbyResponse, AtsCompany } from '../types';

const log = createLogger('ats:ashby');

export async function fetchAshby(c: AtsCompany, limiter: RateLimiter): Promise<CanonicalJob[]> {
  await limiter.acquire();
  const url = `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(c.slug)}?includeCompensation=true`;
  const data = await getJson<AshbyResponse>(url, { logger: log });
  const jobs = data.jobs ?? [];
  log.info(`[${c.slug}] -> ${jobs.length} jobs`);
  return normalizeRows(jobs, (j) => normalizeAshby(c, j), log, (j) => j.id);
}

/** Exported for tests; the fetcher above is the only runtime caller. */
export function normalizeAshby(c: AtsCompany, j: AshbyJob): CanonicalJob {
  const externalId = `ashby:${c.slug}:${j.id}`;
  const locName = j.location?.trim() || null;
  const summary = j.compensation?.compensationTierSummary ?? null;
  const money = parseMoneyRange(summary);
  const hasSalary = money.min !== null;
  // `isRemote` stays authoritative, but hard-defaulting everything else to 'on_site' lost
  // genuinely remote roles: for a curated regions:['EMEA'] employer, EMEA eligibility
  // applies only on the remote branch of buildAtsEligibility, so a misread role returned
  // 'unknown' and never reached the audience. Fall back to the (previously unused)
  // structured `workplaceType`, then to the structured location/title — never the
  // description, whose prose would misread on-site roles as remote.
  const isRemote: RemoteType = j.isRemote
    ? 'remote'
    : mapWorkplace(j.workplaceType) ??
      (isRemoteLabel(locName) || detectRemote(j.title, locName) === 'remote' ? 'remote' : 'on_site');

  return {
    title: (j.title ?? '').trim() || '(untitled)',
    company: c.name || deslug(c.slug),
    location: atsLocation(locName),
    contract_type: mapEmployment(j.employmentType),
    is_remote: isRemote,
    // Candidate eligibility from the company's curated hint (see ats/companies.ts).
    eligibility: buildAtsEligibility(c.eligibility, isRemote, locName),
    salary_min: money.min,
    salary_max: money.max,
    salary_currency: money.currency,
    salary_period: hasSalary ? mapSalaryPeriod(summary) ?? 'year' : null,
    category: j.department?.trim() || j.team?.trim() || null,
    language: null,
    posted_date: isoFromString(j.publishedAt),
    source_name: 'ats',
    source_external_id: externalId,
    source_url: j.jobUrl ?? j.applyUrl ?? null,
    description: j.descriptionPlain?.trim() || stripHtml(j.descriptionHtml),
    raw_json: { provider: 'ashby', company: c.slug, ...j },
    fingerprint: makeFingerprint('ats', externalId),
  };
}

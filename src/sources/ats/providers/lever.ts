import type { CanonicalJob } from '../../../types';
import { makeFingerprint } from '../../../util/fingerprint';
import { detectRemote, mapSalaryPeriod } from '../../../util/classify';
import { stripHtml } from '../../../util/html';
import { getJson } from '../../../util/http';
import { createLogger } from '../../../util/logger';
import type { RateLimiter } from '../../../util/throttle';
import { normalizeRows } from '../../normalizeRows';
import { atsLocation, buildAtsEligibility, deslug, isoFromMs, mapEmployment, mapWorkplace } from '../shared';
import type { AtsCompany, LeverJob } from '../types';

const log = createLogger('ats:lever');

export async function fetchLever(c: AtsCompany, limiter: RateLimiter): Promise<CanonicalJob[]> {
  await limiter.acquire();
  const url = `https://api.lever.co/v0/postings/${encodeURIComponent(c.slug)}?mode=json`;
  const jobs = await getJson<LeverJob[]>(url, { logger: log });
  const list = Array.isArray(jobs) ? jobs : [];
  log.info(`[${c.slug}] -> ${list.length} jobs`);
  return normalizeRows(list, (j) => normalizeLever(c, j), log, (j) => j.id);
}

/** Exported for tests; the fetcher above is the only runtime caller. */
export function normalizeLever(c: AtsCompany, j: LeverJob): CanonicalJob {
  const externalId = `lever:${c.slug}:${j.id}`;
  const cats = j.categories ?? {};
  const locName = cats.location?.trim() || null;
  const range = j.salaryRange ?? null;
  const min = typeof range?.min === 'number' ? range.min : null;
  const max = typeof range?.max === 'number' ? range.max : null;
  const hasSalary = min !== null || max !== null;
  // `workplaceType` is optional on Lever and often absent. With no fallback the posting
  // read as non-remote, and for a curated regions:['EMEA'] employer that matters: EMEA
  // eligibility applies only on the remote branch of buildAtsEligibility, so a genuinely
  // remote role fell through to 'unknown' and never reached the audience. Fall back to
  // the STRUCTURED fields only (title + `categories.location`), never the description —
  // its prose would misread on-site roles as remote.
  const isRemote = mapWorkplace(j.workplaceType) ?? detectRemote(j.text, locName);

  return {
    title: (j.text ?? '').trim() || '(untitled)',
    company: c.name || deslug(c.slug),
    location: atsLocation(locName),
    contract_type: mapEmployment(cats.commitment),
    is_remote: isRemote,
    // Candidate eligibility from the company's curated hint (see ats/companies.ts).
    eligibility: buildAtsEligibility(c.eligibility, isRemote, locName),
    salary_min: min,
    salary_max: max,
    salary_currency: hasSalary ? range?.currency?.trim() || null : null,
    salary_period: hasSalary ? mapSalaryPeriod(range?.interval) ?? 'year' : null,
    category: cats.team?.trim() || cats.department?.trim() || null,
    language: null,
    posted_date: isoFromMs(j.createdAt),
    source_name: 'ats',
    source_external_id: externalId,
    source_url: j.hostedUrl ?? j.applyUrl ?? null,
    description: j.descriptionPlain?.trim() || stripHtml(j.description),
    raw_json: { provider: 'lever', company: c.slug, ...j },
    fingerprint: makeFingerprint('ats', externalId),
  };
}

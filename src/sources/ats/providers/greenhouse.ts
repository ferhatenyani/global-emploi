import type { CanonicalJob } from '../../../types';
import { makeFingerprint } from '../../../util/fingerprint';
import { stripHtml } from '../../../util/html';
import { detectRemote } from '../../../util/classify';
import { getJson } from '../../../util/http';
import { createLogger } from '../../../util/logger';
import type { RateLimiter } from '../../../util/throttle';
import { normalizeRows } from '../../normalizeRows';
import { atsLocation, buildAtsEligibility, deslug, isoFromString } from '../shared';
import type { AtsCompany, GreenhouseJob, GreenhouseResponse } from '../types';

const log = createLogger('ats:greenhouse');

export async function fetchGreenhouse(c: AtsCompany, limiter: RateLimiter): Promise<CanonicalJob[]> {
  await limiter.acquire();
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(c.slug)}/jobs?content=true`;
  const data = await getJson<GreenhouseResponse>(url, { logger: log });
  const jobs = data.jobs ?? [];
  log.info(`[${c.slug}] -> ${jobs.length} jobs`);
  return normalizeRows(jobs, (j) => normalizeGreenhouse(c, j), log, (j) => j.id);
}

/** Exported for the golden-fixture test; the fetcher above is the only runtime caller. */
export function normalizeGreenhouse(c: AtsCompany, j: GreenhouseJob): CanonicalJob {
  const externalId = `greenhouse:${c.slug}:${j.id}`;
  const locName = j.location?.name?.trim() || null;
  // Greenhouse `content` is DOUBLE entity-encoded HTML — decode twice.
  const description = stripHtml(stripHtml(j.content));
  // Remoteness from the STRUCTURED fields only (title + board location), never the free
  // description: detectRemote falls back to a bare \bremote\b, so prose like "remote-first
  // culture" or "no remote option" used to flip an on-site role to 'remote'. That misread
  // is not cosmetic — the remote branch of buildAtsEligibility ignores visaSponsor and,
  // with no globalRemote/regions/countries, returns UNKNOWN, silently discarding the
  // 'sponsored' verdict that curating a visa-sponsoring employer exists to produce.
  // Accepted residual: Greenhouse has no remote field, so a blandly-titled remote role at
  // a visaSponsor employer reads as on-site → 'sponsored'. Still eligible for that
  // employer, which is what the curation asserts — the honest failure direction.
  const isRemote = detectRemote(j.title, locName);

  return {
    title: (j.title ?? '').trim() || '(untitled)',
    company: j.company_name?.trim() || c.name || deslug(c.slug),
    location: atsLocation(locName),
    contract_type: null, // Greenhouse boards don't expose employment type.
    is_remote: isRemote,
    // Candidate eligibility from the company's curated hint (see ats/companies.ts).
    eligibility: buildAtsEligibility(c.eligibility, isRemote, locName),
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    category: j.departments?.[0]?.name?.trim() || null,
    language: j.language?.trim() || null,
    // Use only `first_published` (true posting date). `updated_at` is "last edited"
    // and was masquerading as the posting date, defeating the freshness gate.
    posted_date: isoFromString(j.first_published),
    source_name: 'ats',
    source_external_id: externalId,
    source_url: j.absolute_url ?? null,
    description,
    raw_json: { provider: 'greenhouse', company: c.slug, ...j },
    fingerprint: makeFingerprint('ats', externalId),
  };
}

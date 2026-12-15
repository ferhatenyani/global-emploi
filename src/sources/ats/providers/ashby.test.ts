import { describe, it, expect } from 'vitest';
import { normalizeAshby } from './ashby';
import type { AshbyJob, AtsCompany } from '../types';
import { expectCanonical } from '../../../../tests/helpers/canonical';

// A curated region-open employer (the francophone/EMEA route in ats/companies.ts).
// EMEA eligibility applies ONLY on the remote branch of buildAtsEligibility, so a
// remote role the feed didn't flag via `isRemote` must still be detected as remote.
const company: AtsCompany = {
  provider: 'ashby',
  slug: 'alan',
  name: 'Alan',
  eligibility: { regions: ['EMEA'] },
};

const base: AshbyJob = {
  id: 'job-1',
  title: 'Senior Backend Engineer',
  descriptionPlain: 'Rejoignez notre équipe.',
  jobUrl: 'https://jobs.ashbyhq.com/alan/job-1',
  location: 'Paris',
  department: 'Engineering',
  employmentType: 'FullTime',
  publishedAt: '2026-06-01T00:00:00Z',
};

describe('normalizeAshby', () => {
  it('produces a zod-valid CanonicalJob without lifecycle fields', () => {
    expectCanonical(normalizeAshby(company, base));
  });

  it('isRemote unset + workplaceType "Remote" → remote, and the curated EMEA route applies', () => {
    const job = normalizeAshby(company, { ...base, isRemote: undefined, workplaceType: 'Remote' });
    expect(job.is_remote).toBe('remote');
    expect(job.eligibility.regions).toContain('EMEA');
    expect(job.eligibility.visa).toBe('not_required');
  });

  it('isRemote unset + location "Remote" → remote (structured location fallback)', () => {
    const job = normalizeAshby(company, { ...base, isRemote: undefined, location: 'Remote - EU' });
    expect(job.is_remote).toBe('remote');
    expect(job.eligibility.regions).toContain('EMEA');
    expect(job.location.city).toBeNull();
  });

  it('an on-site job stays on_site: no remote signal, no EMEA claim', () => {
    const job = normalizeAshby(company, base);
    expect(job.is_remote).toBe('on_site');
    expect(job.location.city).toBe('Paris');
    expect(job.location.country).toBe('FR');
    expect(job.contract_type).toBe('full_time');
    expect(job.source_external_id).toBe('ashby:alan:job-1');
    // On-site at a non-sponsoring employer → neutral UNKNOWN (kept, never dropped):
    // the curated EMEA claim covers remote roles only.
    expect(job.eligibility.visa).toBeNull();
    expect(job.eligibility.regions).toHaveLength(0);
  });

  it('workplaceType "Hybrid" is mapped rather than flattened to on_site', () => {
    const job = normalizeAshby(company, { ...base, workplaceType: 'Hybrid' });
    expect(job.is_remote).toBe('hybrid');
  });
});

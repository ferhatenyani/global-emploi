import { describe, it, expect } from 'vitest';
import { normalizeLever } from './lever';
import type { AtsCompany, LeverJob } from '../types';
import { expectCanonical } from '../../../../tests/helpers/canonical';

// A curated region-open employer (the francophone/EMEA route in ats/companies.ts).
// EMEA eligibility applies ONLY on the remote branch of buildAtsEligibility, so a
// remote role the feed didn't flag must still be detected as remote or it never
// reaches the audience.
const company: AtsCompany = {
  provider: 'lever',
  slug: 'qonto',
  name: 'Qonto',
  eligibility: { regions: ['EMEA'] },
};

const base: LeverJob = {
  id: 'abc-123',
  text: 'Senior Backend Engineer',
  descriptionPlain: 'Rejoignez notre équipe.',
  hostedUrl: 'https://jobs.lever.co/qonto/abc-123',
  createdAt: 1_780_000_000_000,
  categories: { commitment: 'Full-time', team: 'Engineering', location: 'Paris' },
};

describe('normalizeLever', () => {
  it('produces a zod-valid CanonicalJob without lifecycle fields', () => {
    expectCanonical(normalizeLever(company, base));
  });

  it('no workplaceType + location "Remote" → remote, and the curated EMEA route applies', () => {
    const job = normalizeLever(company, {
      ...base,
      workplaceType: undefined,
      categories: { ...base.categories, location: 'Remote - Europe' },
    });
    expect(job.is_remote).toBe('remote');
    expect(job.eligibility.regions).toContain('EMEA');
    expect(job.eligibility.visa).toBe('not_required');
    // "Remote - Europe" is not a real place: it must not leak into location.city.
    expect(job.location.city).toBeNull();
  });

  it('explicit workplaceType stays authoritative over the fallback', () => {
    const job = normalizeLever(company, { ...base, workplaceType: 'hybrid' });
    expect(job.is_remote).toBe('hybrid');
  });

  it('a normal on-site job is unchanged: no remote signal, no EMEA claim', () => {
    const job = normalizeLever(company, base);
    expect(job.is_remote).toBeNull();
    expect(job.location.city).toBe('Paris');
    expect(job.location.country).toBe('FR');
    expect(job.contract_type).toBe('full_time');
    expect(job.source_external_id).toBe('lever:qonto:abc-123');
    // On-site at a non-sponsoring employer → neutral UNKNOWN (kept, never dropped):
    // the curated EMEA claim covers remote roles only.
    expect(job.eligibility.visa).toBeNull();
    expect(job.eligibility.regions).toHaveLength(0);
  });
});

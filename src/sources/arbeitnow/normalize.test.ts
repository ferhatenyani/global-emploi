import { describe, it, expect } from 'vitest';
import { normalizeArbeitnow } from './normalize';
import type { ArbeitnowResponse } from './types';
import { expectCanonical } from '../../../tests/helpers/canonical';
import visaFixture from '../../../tests/fixtures/arbeitnow/visa_sponsorship.json';
import remoteFixture from '../../../tests/fixtures/arbeitnow/remote.json';

const visaRows = (visaFixture as ArbeitnowResponse).data!;
const remoteRows = (remoteFixture as ArbeitnowResponse).data!;
const visaJob = visaRows[0]!;
const remoteJob = remoteRows[0]!;

describe('normalizeArbeitnow (golden fixture)', () => {
  it('both filter views produce zod-valid CanonicalJobs without lifecycle fields', () => {
    // EVERY fixture row, not just the first — the ?visa_sponsorship=true fixture
    // carries a second, remote:true row (the live both-feeds shape, §4d).
    for (const row of visaRows) expectCanonical(normalizeArbeitnow(row, 'visa_sponsorship'));
    for (const row of remoteRows) expectCanonical(normalizeArbeitnow(row, 'remote'));
  });

  it('quirk: the sponsored view also returns remote rows (independent axes)', () => {
    const job = normalizeArbeitnow(visaRows[1]!, 'visa_sponsorship');
    expect(job.is_remote).toBe('remote');
    expect(job.eligibility.visa).toBe('sponsored');
    // Both facts are true and both are kept; it is evaluateEligibility that must
    // not gate this row by DE. See src/eligibility/sponsored-gate.contract.test.ts.
    expect(job.location.country).toBe('DE');
  });

  it('quirk: eligibility is derived from the server-side filter (visa_sponsorship → sponsored, worldwide)', () => {
    const job = normalizeArbeitnow(visaJob, 'visa_sponsorship');
    expect(job.title).toBe('Software Engineer');
    expect(job.company).toBe('TechBerlin');
    expect(job.source_name).toBe('arbeitnow');
    expect(job.source_external_id).toBe('software-engineer-techberlin-123');
    expect(job.contract_type).toBe('full_time');
    expect(job.eligibility.visa).toBe('sponsored');
    expect(job.eligibility.worldwide).toBe(true);
    // The city label is resolved to a physical country (§4d) — "Berlin" → DE.
    // This board's sponsored view is one of the two inputs to the destination
    // gate, and DE is not a sponsor-target country.
    expect(job.location.country).toBe('DE');
    // Arbeitnow exposes no salary.
    expect(job.salary_min).toBeNull();
  });

  it('quirk: remote filter → not_required visa, NOT claimed worldwide (Germany/EU board)', () => {
    const job = normalizeArbeitnow(remoteJob, 'remote');
    expect(job.is_remote).toBe('remote');
    expect(job.eligibility.visa).toBe('not_required');
    expect(job.eligibility.worldwide).toBe(false);
    // "Remote" names no place: city AND country both stay null rather than
    // inventing a location. The gate never sees this row anyway (not sponsored).
    expect(job.location.city).toBeNull();
    expect(job.location.country).toBeNull();
  });
});

import { describe, it, expect } from 'vitest';
import { normalizeJobicy } from './normalize';
import type { JobicyResponse } from './types';
import { expectCanonical } from '../../../tests/helpers/canonical';
import fixture from '../../../tests/fixtures/jobicy/response.json';

const jobs = (fixture as JobicyResponse).jobs!;

describe('normalizeJobicy (golden fixture)', () => {
  it('every job is a zod-valid CanonicalJob without lifecycle fields', () => {
    for (const raw of jobs) expectCanonical(normalizeJobicy(raw));
  });

  it('maps key fields and "Anywhere" → worldwide eligibility', () => {
    const job = normalizeJobicy(jobs[0]!);
    expect(job.title).toBe('Marketing Lead');
    expect(job.company).toBe('Spotly');
    expect(job.source_name).toBe('jobicy');
    expect(job.is_remote).toBe('remote');
    expect(job.eligibility.worldwide).toBe(true);
    expect(job.salary_min).toBeNull();
    // Industry HTML entity is decoded.
    expect(job.category).toBe('Marketing & Sales');
  });

  it('quirk: string salaries coerce to numbers, comma-joined jobGeo splits to region + country', () => {
    const job = normalizeJobicy(jobs[1]!);
    // annualSalaryMin/Max arrive as numeric STRINGS.
    expect(job.salary_min).toBe(70000);
    expect(job.salary_max).toBe(90000);
    expect(job.salary_currency).toBe('USD');
    expect(job.salary_period).toBe('year');
    // "APAC, Australia" → region token + country code.
    expect(job.eligibility.regions).toEqual(['APAC']);
    expect(job.eligibility.countries).toEqual(['AU']);
    expect(job.eligibility.worldwide).toBe(false);
  });
});

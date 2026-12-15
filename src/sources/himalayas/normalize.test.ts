import { describe, it, expect } from 'vitest';
import { normalizeHimalayas } from './normalize';
import type { HimalayasResponse } from './types';
import { expectCanonical } from '../../../tests/helpers/canonical';
import fixture from '../../../tests/fixtures/himalayas/response.json';

const jobs = (fixture as HimalayasResponse).jobs!;

describe('normalizeHimalayas (golden fixture)', () => {
  it('every job is a zod-valid CanonicalJob without lifecycle fields', () => {
    for (const raw of jobs) expectCanonical(normalizeHimalayas(raw));
  });

  it('maps key fields and a country restriction on a plain listing', () => {
    const job = normalizeHimalayas(jobs[0]!);
    expect(job.title).toBe('Machine Learning Engineer');
    expect(job.company).toBe('DataCo');
    expect(job.source_name).toBe('himalayas');
    expect(job.is_remote).toBe('remote');
    expect(job.contract_type).toBe('full_time');
    expect(job.salary_min).toBe(100000);
    expect(job.salary_max).toBe(150000);
    expect(job.salary_currency).toBe('CAD');
    expect(job.salary_period).toBe('year');
    expect(job.eligibility.countries).toEqual(['CA']);
    expect(job.eligibility.worldwide).toBe(false);
  });

  it('quirk: placeholder companyName "name" falls back to the de-slugged slug', () => {
    const job = normalizeHimalayas(jobs[1]!);
    expect(job.company).toBe('Acme Corp');
    expect(job.eligibility.worldwide).toBe(true);
  });
});

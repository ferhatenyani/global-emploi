import { describe, it, expect } from 'vitest';
import { normalizeRemotive } from './normalize';
import type { RemotiveJob, RemotiveResponse } from './types';
import { expectCanonical } from '../../../tests/helpers/canonical';
import fixture from '../../../tests/fixtures/remotive/response.json';

const jobs = (fixture as RemotiveResponse).jobs!;

/** Minimal salaried listing — only the fields that drive salary parsing. */
function salaryJob(salary: string): RemotiveJob {
  return { id: 99, title: 'Engineer', candidate_required_location: 'Worldwide', salary };
}

describe('normalizeRemotive (golden fixture)', () => {
  it('every job is a zod-valid CanonicalJob without lifecycle fields', () => {
    for (const raw of jobs) expectCanonical(normalizeRemotive(raw));
  });

  it('maps key fields and worldwide eligibility on a plain remote listing', () => {
    const job = normalizeRemotive(jobs[0]!);
    expect(job.title).toBe('Senior Backend Engineer');
    expect(job.company).toBe('Acme Cloud');
    expect(job.source_name).toBe('remotive');
    expect(job.source_url).toContain('remotive.com');
    expect(job.is_remote).toBe('remote');
    expect(job.contract_type).toBe('full_time');
    // candidate_required_location "Worldwide" → open to anyone.
    expect(job.eligibility.worldwide).toBe(true);
    expect(job.eligibility.visa).toBe('not_required');
    // No salary string → salary stays null (period only set when a figure parses).
    expect(job.salary_min).toBeNull();
    expect(job.salary_period).toBeNull();
    // HTML is stripped to plain text (tag boundaries collapse to spaces).
    expect(job.description).toBe('Build resilient APIs .');
  });

  it('quirk: free-text salary "$80k - $100k" parses, region restriction → country', () => {
    const job = normalizeRemotive(jobs[1]!);
    expect(job.salary_min).toBe(80000);
    expect(job.salary_max).toBe(100000);
    expect(job.salary_currency).toBe('USD');
    expect(job.salary_period).toBe('year');
    // "USA" is a candidate restriction, not worldwide.
    expect(job.eligibility.worldwide).toBe(false);
    expect(job.eligibility.countries).toEqual(['US']);
  });

  it('reads the period from the salary text — monthly pay is not annualized', () => {
    const job = normalizeRemotive(salaryJob('$4,000/month'));
    expect(job.salary_min).toBe(4_000);
    expect(job.salary_period).toBe('month');
  });

  it('falls back to year when a salaried listing names no period', () => {
    const job = normalizeRemotive(salaryJob('$80k - $100k'));
    expect(job.salary_min).toBe(80_000);
    expect(job.salary_period).toBe('year');
  });

  it('leaves period null when there is no salary figure', () => {
    // No currency ⇒ no figure parses ⇒ period stays null even if a word is present.
    const job = normalizeRemotive(salaryJob('competitive, paid monthly'));
    expect(job.salary_min).toBeNull();
    expect(job.salary_period).toBeNull();
  });
});

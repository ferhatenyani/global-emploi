import { describe, it, expect } from 'vitest';
import { normalizeRemoteOK } from './normalize';
import type { RemoteOKJob } from './types';
import { expectCanonical } from '../../../tests/helpers/canonical';
import fixture from '../../../tests/fixtures/remoteok/response.json';

/**
 * The raw RemoteOK array's FIRST element is a legal/attribution object (no
 * id/position), not a job. The client drops it with this exact predicate
 * (src/sources/remoteok/client.ts) before normalizing — replicated here so the
 * fixture can carry the real leading object and the quirk stays covered offline.
 */
function isRemoteOkJob(e: unknown): e is RemoteOKJob {
  return typeof e === 'object' && e !== null && 'id' in e && 'position' in e;
}

const raw = fixture as unknown[];
const jobs = raw.filter(isRemoteOkJob);

describe('normalizeRemoteOK (golden fixture)', () => {
  it('quirk: leading legal/attribution object is not a job and is dropped', () => {
    expect(raw.length).toBe(3);
    expect(jobs.length).toBe(2); // the legal object filtered out
  });

  it('every job is a zod-valid CanonicalJob without lifecycle fields', () => {
    for (const j of jobs) expectCanonical(normalizeRemoteOK(j));
  });

  it('quirk: flag emoji stripped from location, zero salary → null', () => {
    const job = normalizeRemoteOK(jobs[0]!);
    expect(job.title).toBe('Staff Engineer');
    expect(job.company).toBe('Hooli');
    expect(job.source_name).toBe('remoteok');
    expect(job.is_remote).toBe('remote');
    // "🇺🇸 United States" → flag stripped → country US.
    expect(job.eligibility.countries).toEqual(['US']);
    expect(job.eligibility.worldwide).toBe(false);
    // salary_min/max 0 in the feed means "absent" → null, no currency.
    expect(job.salary_min).toBeNull();
    expect(job.salary_max).toBeNull();
    expect(job.salary_currency).toBeNull();
  });

  it('maps salary to USD/year and Worldwide → worldwide eligibility', () => {
    const job = normalizeRemoteOK(jobs[1]!);
    expect(job.salary_min).toBe(90000);
    expect(job.salary_max).toBe(140000);
    expect(job.salary_currency).toBe('USD');
    expect(job.salary_period).toBe('year');
    expect(job.eligibility.worldwide).toBe(true);
  });
});

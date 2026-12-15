import { describe, it, expect } from 'vitest';
import { normalizeJobBank, parseJobBankSalary } from './normalize';
import { parseJobBankFeed } from './parse';
import { expectCanonical } from '../../../tests/helpers/canonical';
import { readFixture } from '../../../tests/helpers/fixtures';
import type { JobBankFeedEntry } from './types';

const entries = parseJobBankFeed(readFixture('jobbank/feed.atom.xml'));
const byTitle = (title: string): JobBankFeedEntry =>
  entries.find((e) => e.title === title) ?? (() => { throw new Error(`fixture lacks "${title}"`); })();

describe('normalizeJobBank (golden fixture)', () => {
  it('every entry is a zod-valid CanonicalJob without lifecycle fields', () => {
    for (const entry of entries) expectCanonical(normalizeJobBank(entry));
  });

  it('maps the fields the open-data CSV never had: employer and a real posting URL', () => {
    const job = normalizeJobBank(byTitle('dental assistant'));
    expect(job.title).toBe('dental assistant');
    expect(job.company).toBe('Larry Uteck Dentistry');
    expect(job.source_url).toBe('https://www.jobbank.gc.ca/jobsearch/jobposting/50143920');
    expect(job.source_name).toBe('job_bank');
    expect(job.source_external_id).toBe('3620572');
    expect(job.posted_date).toBe('2026-08-24T03:51:00.000Z');
    expect(job.language).toBe('en');
  });

  it('splits "City (PROV)" into city + province and pins the country to CA', () => {
    const job = normalizeJobBank(byTitle('dental assistant'));
    expect(job.location).toEqual({ city: 'Bedford', region: 'NS', country: 'CA', lat: null, lng: null });
  });

  it('keeps accented city names intact', () => {
    const job = normalizeJobBank(byTitle('pharmacy technical assistant'));
    expect(job.location.city).toBe('Témiscaming');
    expect(job.location.region).toBe('QC');
  });

  it('states the foreign-candidate signal as visa=sponsored, with auditable raw', () => {
    const job = normalizeJobBank(byTitle('dental assistant'));
    expect(job.eligibility.visa).toBe('sponsored');
    expect(job.eligibility.worldwide).toBe(false);
    expect(job.eligibility.countries).toEqual([]);
    expect(job.eligibility.regions).toEqual([]);
    expect(job.eligibility.raw).toContain('fglo=1');
  });

  it('never guesses remoteness or contract type — neither is in the feed', () => {
    for (const entry of entries) {
      const job = normalizeJobBank(entry);
      expect(job.is_remote).toBeNull();
      expect(job.contract_type).toBeNull();
    }
  });

  it('fingerprints on the job number and is stable across runs', () => {
    const a = normalizeJobBank(byTitle('dental assistant'));
    const b = normalizeJobBank(byTitle('dental assistant'));
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.fingerprint).not.toBe(normalizeJobBank(byTitle('pediatrician')).fingerprint);
  });

  it('refuses an entry with no job number rather than inventing one', () => {
    expect(() => normalizeJobBank({ ...byTitle('dental assistant'), jobNumber: '  ' })).toThrow();
  });
});

describe('parseJobBankSalary', () => {
  it('reads a single hourly rate as CAD — not USD, and not bounded to annual sanity limits', () => {
    // util/salary.parseMoneyRange would call this "$30 USD" and then drop it for
    // being below its MIN_ANNUAL floor. Both are why this parser exists.
    expect(parseJobBankSalary('$30.00 hourly')).toEqual({
      min: 30, max: null, currency: 'CAD', period: 'hour',
    });
  });

  it('reads an hourly range, ignoring the "(to be negotiated)" tail', () => {
    expect(parseJobBankSalary('$18.00 to $25.00 hourly (to be negotiated)')).toEqual({
      min: 18, max: 25, currency: 'CAD', period: 'hour',
    });
  });

  it('reads thousands separators in an annual figure', () => {
    expect(parseJobBankSalary('$35,360.00 annually')).toEqual({
      min: 35360, max: null, currency: 'CAD', period: 'year',
    });
    expect(parseJobBankSalary('$250,000.00 to $350,000.00 annually (to be negotiated)')).toEqual({
      min: 250000, max: 350000, currency: 'CAD', period: 'year',
    });
  });

  it('reads weekly and monthly periods', () => {
    expect(parseJobBankSalary('$1,000.00 to $2,000.00 weekly (to be negotiated)')).toEqual({
      min: 1000, max: 2000, currency: 'CAD', period: 'week',
    });
    expect(parseJobBankSalary('$4,500.00 monthly')).toEqual({
      min: 4500, max: null, currency: 'CAD', period: 'month',
    });
  });

  it('DROPS a salary whose period we cannot represent ("biweekly") rather than storing a bare number', () => {
    // SALARY_PERIODS has no biweekly token. "2,000" with no period reads as
    // monthly or annual to whoever sees it — worse than showing nothing.
    expect(parseJobBankSalary('$2,000.00 biweekly')).toEqual({
      min: null, max: null, currency: null, period: null,
    });
    const job = normalizeJobBank(byTitle('pharmacy technical assistant'));
    expect(job.salary_min).toBeNull();
    expect(job.salary_currency).toBeNull();
    // ...but the original text survives in the description, so nothing is lost.
    expect(job.description).toContain('$2,000.00 biweekly');
  });

  it('returns nothing for absent, period-less or figure-less labels', () => {
    const empty = { min: null, max: null, currency: null, period: null };
    expect(parseJobBankSalary(null)).toEqual(empty);
    expect(parseJobBankSalary('to be negotiated')).toEqual(empty);
    expect(parseJobBankSalary('salary hourly, see posting')).toEqual(empty);
  });

  it('keeps only the first figure when the pair is inverted or there are three', () => {
    expect(parseJobBankSalary('$25.00 to $18.00 hourly')).toEqual({
      min: 25, max: null, currency: 'CAD', period: 'hour',
    });
    expect(parseJobBankSalary('$10.00 $20.00 $30.00 hourly')).toEqual({
      min: 10, max: null, currency: 'CAD', period: 'hour',
    });
  });
});

describe('location parsing edge cases', () => {
  const withLocation = (locationLabel: string | null): JobBankFeedEntry => ({
    ...byTitle('dental assistant'),
    locationLabel,
  });

  it('leaves an unrecognized bracketed code as part of the city, never a bogus province', () => {
    expect(normalizeJobBank(withLocation('Springfield (ZZ)')).location).toMatchObject({
      city: 'Springfield (ZZ)', region: null, country: 'CA',
    });
  });

  it('handles a label with no province at all', () => {
    expect(normalizeJobBank(withLocation('Various locations')).location).toMatchObject({
      city: 'Various locations', region: null,
    });
    expect(normalizeJobBank(withLocation(null)).location).toMatchObject({ city: null, region: null });
  });

  it('accepts a lower-cased province code', () => {
    expect(normalizeJobBank(withLocation('Calgary (ab)')).location).toMatchObject({
      city: 'Calgary', region: 'AB',
    });
  });
});

/**
 * Regression lock: `location.country` is pinned to ISO 3166-1 alpha-2.
 *
 * WHY THIS IS A SCHEMA RULE AND NOT JUST A CONVENTION. `country` stopped being
 * descriptive metadata when the visa-sponsored destination gate started reading
 * it (evaluate.ts, ARCHITECTURE.md §4d). It is now a DECISION INPUT, and a dirty
 * value does not fail loudly — it produces a confident, wrong 'ineligible' for a
 * relocation listing, which under INGEST_ELIGIBILITY_FILTER=on means the row is
 * dropped before the write and cannot be recovered by a later recompute.
 *
 * Dropping the job at validation is the cheaper error of the two: the pipeline
 * re-ingests the source every run, so a dropped row comes back as soon as the
 * normalizer is fixed, whereas a wrong verdict never heals on its own.
 *
 * The other end of the same invariant is the jobs_country_iso2_chk CHECK in
 * migration 0038, which covers writers that never pass through this schema
 * (hand-written backfills, CSV imports, SQL-editor UPDATEs). If you relax one,
 * relax the other.
 */
import { describe, expect, it } from 'vitest';
import { CanonicalJobSchema } from './types';
import { resolveJobCountry } from './location/resolve';

const baseJob = {
  source_name: 'arbeitnow',
  source_external_id: 'X',
  title: 'T',
  company: 'C',
  location: { city: null, region: null, country: null, lat: null, lng: null },
  contract_type: null,
  is_remote: 'on_site' as const,
  eligibility: {
    worldwide: false,
    regions: [],
    countries: [],
    timezones: null,
    visa: 'sponsored' as const,
    raw: null,
  },
  salary_min: null,
  salary_max: null,
  salary_currency: null,
  salary_period: null,
  category: null,
  language: null,
  posted_date: null,
  description: null,
  source_url: null,
  raw_json: {},
  fingerprint: 'fp',
};

const parseWithCountry = (country: unknown) =>
  CanonicalJobSchema.safeParse({ ...baseJob, location: { ...baseJob.location, country } });

describe('CanonicalJob location.country — ISO-2 shape', () => {
  it.each(['FR', 'CA', 'DZ', 'GB', 'ZZ'])('accepts %s', (country) => {
    const parsed = parseWithCountry(country);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.location.country).toBe(country);
  });

  it('accepts null — "could not resolve" is a first-class value the gate handles', () => {
    const parsed = parseWithCountry(null);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.location.country).toBeNull();
  });

  // Each of these would have been read as a country by the gate and judged
  // against AUDIENCE_SPONSOR_COUNTRIES, producing a silent false 'ineligible'.
  it.each([
    ['lower case', 'fr'],
    ['mixed case', 'Fr'],
    ['ISO-3', 'FRA'],
    ['full name', 'France'],
    ['empty string', ''],
    ['leading space', ' FR'],
    ['trailing tab', 'FR\u0009'],
    ['non-breaking space', '\u00A0FR'],
    ['byte-order mark', '\uFEFFFR'],
    ['whitespace only', '\u0009'],
    ['digits', '12'],
  ])('rejects %s', (_label, country) => {
    expect(parseWithCountry(country).success).toBe(false);
  });

  it('the resolver never emits a value this schema rejects', () => {
    // The gazetteer is the only producer of a non-null country in the pipeline
    // (plus job_bank's hardcoded 'CA'), so the two must not be able to disagree.
    const labels = [
      'Paris, France',
      'Remote - Canada',
      'Berlin, Germany',
      'Hybrid',
      'In-Office',
      'Distributed',
      '  ',
      '',
      null,
      undefined,
    ];
    for (const label of labels) {
      expect(parseWithCountry(resolveJobCountry(label)).success).toBe(true);
    }
  });
});

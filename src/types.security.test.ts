/**
 * Security regression: `source_url` coercion in the canonical schema.
 *
 * The schema is defense-in-depth against DOM-XSS via <a href=javascript:>:
 * every non-http(s) scheme must be coerced to null WITHOUT dropping the whole
 * job. UI code additionally guards with safeExternalUrl(), so a regression here
 * plus a regression there is what it would take to reintroduce the bug — this
 * test locks the pipeline side.
 *
 * If this test fails, look at src/types.ts CanonicalJobSchema.source_url —
 * the .transform() rule is the invariant.
 */
import { describe, expect, it } from 'vitest';
import { CanonicalJobSchema } from './types';

const baseJob = {
  source_name: 'remotive',
  source_external_id: 'X',
  title: 'T',
  company: 'C',
  location: { city: null, region: null, country: null, lat: null, lng: null },
  contract_type: null,
  is_remote: 'remote' as const,
  eligibility: {
    worldwide: true,
    regions: [],
    countries: [],
    timezones: null,
    visa: 'not_required' as const,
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
  raw_json: {},
  fingerprint: 'fp',
};

describe('CanonicalJob source_url — scheme coercion', () => {
  const dangerousInputs: Array<[string, null]> = [
    ['javascript:alert(1)', null],
    ['JAVASCRIPT:alert(1)', null],
    ['data:text/html,<script>alert(1)</script>', null],
    ['vbscript:msgbox', null],
    ['file:///etc/passwd', null],
    ['//evil.example', null],
    ['ftp://x', null],
  ];

  for (const [input, expected] of dangerousInputs) {
    it(`coerces ${JSON.stringify(input)} to null`, () => {
      const parsed = CanonicalJobSchema.safeParse({ ...baseJob, source_url: input });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.source_url).toBe(expected);
    });
  }

  const safeInputs: Array<[string, string]> = [
    ['http://ok.example', 'http://ok.example'],
    ['https://ok.example/path?q=1', 'https://ok.example/path?q=1'],
    ['HTTPS://OK.EXAMPLE', 'HTTPS://OK.EXAMPLE'],
  ];

  for (const [input, expected] of safeInputs) {
    it(`preserves ${JSON.stringify(input)}`, () => {
      const parsed = CanonicalJobSchema.safeParse({ ...baseJob, source_url: input });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.source_url).toBe(expected);
    });
  }

  it('preserves the job when the url is null', () => {
    const parsed = CanonicalJobSchema.safeParse({ ...baseJob, source_url: null });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.source_url).toBeNull();
  });

  it('drops a bad url but keeps the job (never throws on a dangerous scheme)', () => {
    const parsed = CanonicalJobSchema.safeParse({
      ...baseJob,
      source_url: 'javascript:alert(1)',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.source_url).toBeNull();
      expect(parsed.data.title).toBe('T'); // rest of the job survives
    }
  });
});

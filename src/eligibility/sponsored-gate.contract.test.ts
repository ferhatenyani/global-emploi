/**
 * CONTRACT: the visa-sponsored destination gate (ARCHITECTURE.md §4d) never
 * judges a fully-remote listing — checked against what the REAL normalizers
 * emit, not against hand-built `Eligibility` literals.
 *
 * Why this file exists. The gate shipped with the claim "remote listings are
 * untouched BY CONSTRUCTION: remote rows carry visa='not_required', never
 * 'sponsored'". That was false. `visa` and `is_remote` are independent axes:
 * Arbeitnow derives visa from WHICH FILTERED VIEW surfaced the row and
 * remoteness from the row's own `remote` flag, so a slug present in both
 * ?visa_sponsorship=true and ?remote=true is normalized 'sponsored' + 'remote'.
 * The gate then judged a fully-remote, worldwide job by its employer's office
 * country and called it 'ineligible' — dropped before the write once
 * INGEST_ELIGIBILITY_FILTER is on.
 *
 * The rule now exempts remote rows itself (`requiresRelocation` in evaluate.ts),
 * so the property no longer depends on every normalizer keeping an invariant.
 * These tests are what KEEPS it that way: evaluate.test.ts pins the rule against
 * synthetic facts, and this file pins that the facts the normalizers actually
 * produce stay on the right side of it.
 */
import { describe, it, expect } from 'vitest';
import { buildRemoteBoardEligibility, evaluateEligibility, type Audience } from './index';
import { normalizeArbeitnow } from '../sources/arbeitnow/normalize';
import { buildAtsEligibility } from '../sources/ats/shared';
import type { CanonicalJob } from '../types';
import type { ArbeitnowResponse } from '../sources/arbeitnow/types';
import visaFixture from '../../tests/fixtures/arbeitnow/visa_sponsorship.json';
import remoteFixture from '../../tests/fixtures/arbeitnow/remote.json';
import { normalizeJobBank } from '../sources/jobbank/normalize';
import { parseJobBankFeed } from '../sources/jobbank/parse';
import { readFixture } from '../../tests/helpers/fixtures';

/** Mirrors the config.ts defaults; kept inline so the test needs no env. */
const MAGHREB: Audience = {
  countries: ['DZ', 'MA', 'TN', 'LY', 'MR'],
  regions: ['AFRICA', 'MENA', 'EMEA'],
  timezones: [0, 1, 2, 3],
  sponsorCountries: ['CA', 'FR', 'IT', 'BE', 'AU', 'ES'],
  allowUnresolvedSponsorCountry: false,
  // §4e: where a job may physically sit when the listing claims nothing about
  // who may take it. Default in config.ts = countries ∪ sponsorCountries.
  serveCountries: ['DZ', 'MA', 'TN', 'LY', 'MR', 'CA', 'FR', 'IT', 'BE', 'AU', 'ES'],
  countryGate: true,
};

const arbeitnowVisaRows = (visaFixture as ArbeitnowResponse).data!;
const arbeitnowRemoteRows = (remoteFixture as ArbeitnowResponse).data!;

/**
 * Every real normalizer output we can build without network. Each entry is a
 * genuine CanonicalJob, so the eligibility facts under test are the ones the
 * pipeline would actually store.
 */
const corpus: CanonicalJob[] = [
  ...arbeitnowVisaRows.map((row) => normalizeArbeitnow(row, 'visa_sponsorship')),
  ...arbeitnowRemoteRows.map((row) => normalizeArbeitnow(row, 'remote')),
];

describe('sponsored-destination gate — contract against real normalizer output', () => {
  it('the fixture corpus really does contain a remote + sponsored row', () => {
    // Guard the guard: if a fixture edit ever removes this combination, the
    // tests below would pass vacuously and stop protecting anything.
    const both = corpus.filter(
      (j) => j.is_remote === 'remote' && j.eligibility.visa === 'sponsored',
    );
    expect(both.length).toBeGreaterThan(0);
    // ...and it resolves to an out-of-scope office country, which is exactly what
    // made the pre-fix gate reject it.
    expect(both.some((j) => j.location.country === 'DE')).toBe(true);
  });

  it('a remote + sponsored Arbeitnow row is eligible (the shipped regression)', () => {
    const job = corpus.find(
      (j) => j.is_remote === 'remote' && j.eligibility.visa === 'sponsored',
    )!;
    expect(job.eligibility.worldwide).toBe(true);
    expect(job.location.country).toBe('DE'); // NOT in AUDIENCE_SPONSOR_COUNTRIES
    expect(evaluateEligibility(MAGHREB, job)).toBe('eligible');
  });

  it('an on-site sponsored row IS still gated by its country (the feature works)', () => {
    const job = corpus.find(
      (j) => j.is_remote !== 'remote' && j.eligibility.visa === 'sponsored',
    )!;
    expect(job.location.country).toBe('DE');
    expect(evaluateEligibility(MAGHREB, job)).toBe('ineligible');
    // ...and the same row in a destination country is served.
    expect(
      evaluateEligibility({ ...MAGHREB, sponsorCountries: ['DE'] }, job),
    ).toBe('eligible');
  });

  it('PROPERTY: no normalizer output that is remote can be moved by the gate', () => {
    const remoteJobs = corpus.filter((j) => j.is_remote === 'remote');
    expect(remoteJobs.length).toBeGreaterThan(0);
    for (const job of remoteJobs) {
      const baseline = evaluateEligibility(MAGHREB, {
        ...job,
        location: { ...job.location, country: null },
      });
      for (const country of ['FR', 'DE', 'US', null]) {
        for (const sponsorCountries of [['CA'], ['DE'], ['ZZ']]) {
          const verdict = evaluateEligibility(
            { ...MAGHREB, sponsorCountries },
            { ...job, location: { ...job.location, country } },
          );
          expect(verdict, `${job.source_external_id} moved by the gate`).toBe(baseline);
        }
      }
    }
  });
});

/**
 * job_bank (ARCHITECTURE.md 4f) is the third producer of visa='sponsored', and
 * the first whose rows are ALWAYS on-site in a destination country. That is
 * precisely the combination the 4d gate exists to judge, so pin it against real
 * normalizer output rather than trusting the source comment.
 */
describe('sponsored-destination gate — Job Bank foreign-candidate rows', () => {
  const jobBankCorpus = parseJobBankFeed(readFixture('jobbank/feed.atom.xml')).map(normalizeJobBank);

  it('the fixture really is sponsored, non-remote and Canadian', () => {
    expect(jobBankCorpus.length).toBeGreaterThan(0);
    for (const job of jobBankCorpus) {
      expect(job.eligibility.visa).toBe('sponsored');
      expect(job.is_remote).not.toBe('remote');
      expect(job.location.country).toBe('CA');
    }
  });

  it('every row is eligible — CA is in AUDIENCE_SPONSOR_COUNTRIES', () => {
    for (const job of jobBankCorpus) {
      expect(evaluateEligibility(MAGHREB, job), job.source_external_id).toBe('eligible');
    }
  });

  it('and the gate really is what governs them: drop CA and they all fall out', () => {
    // Proves the verdict comes from the destination gate rather than from some
    // other branch happening to answer 'eligible' first.
    const withoutCanada = { ...MAGHREB, sponsorCountries: ['FR', 'IT', 'BE', 'AU', 'ES'] };
    for (const job of jobBankCorpus) {
      expect(evaluateEligibility(withoutCanada, job), job.source_external_id).toBe('ineligible');
    }
  });
});

/**
 * The other two eligibility builders. Neither can emit remote + 'sponsored'
 * today, which is worth pinning: if that ever changes the rule already handles
 * it (above), but the change should be a deliberate, visible one.
 */
describe('sponsored-destination gate — the other eligibility builders', () => {
  it('buildRemoteBoardEligibility never emits sponsored', () => {
    for (const labels of [[], ['Worldwide'], ['EMEA'], ['France'], [null, undefined, '  ']]) {
      expect(buildRemoteBoardEligibility(labels).visa).toBe('not_required');
    }
  });

  it('buildAtsEligibility emits not_required for remote roles, sponsored only off-remote', () => {
    // The strongest curated hint available: a visa sponsor that also hires
    // globally for remote. The remote branch still wins.
    const hint = { visaSponsor: true, globalRemote: true };
    expect(buildAtsEligibility(hint, 'remote').visa).toBe('not_required');
    for (const arrangement of ['on_site', 'hybrid', null] as const) {
      expect(buildAtsEligibility(hint, arrangement).visa).toBe('sponsored');
    }
  });
});

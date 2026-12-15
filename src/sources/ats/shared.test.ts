import { describe, it, expect } from 'vitest';
import { buildAtsEligibility } from './shared';

describe('buildAtsEligibility', () => {
  it('upper-cases curated country hints so they survive EligibilitySchema (/^[A-Z]{2}$/)', () => {
    // A lowercase curated 'fr' would fail zod and drop EVERY remote job of the company.
    const elig = buildAtsEligibility({ countries: ['fr'] }, 'remote');
    expect(elig.countries).toEqual(['FR']);
    expect(elig.visa).toBe('not_required');
  });
});

/**
 * §4e — a remote posting whose own label NAMES a country is stating who may take
 * it ("Remote - US" = you must reside in the US), not merely where the office is.
 * That belongs on the CANDIDATE axis, where the ordinary geo-lock rule closes it,
 * rather than in the location gate — which must never judge a remote row by its
 * employer's address (the §4d category error).
 *
 * Live impact (2026-08-21, 5,016-row ats corpus): 904 rows carry such a label;
 * US 469, FR 62, GB 54, CA 52, DE 47. All become 'ineligible' for a Maghreb
 * audience, and none of them are on the sponsored route (0 of 3,010).
 */
describe('buildAtsEligibility — label-stated residency restriction (§4e)', () => {
  it('reads a remote label that names a country as a candidate restriction', () => {
    const elig = buildAtsEligibility({ visaSponsor: true }, 'remote', 'Remote - US');
    expect(elig.countries).toEqual(['US']);
    expect(elig.worldwide).toBe(false);
    expect(elig.visa).toBe('not_required');
    expect(elig.raw).toContain('label:remote-in US');
  });

  it('the posting-specific label OVERRIDES the broader curated claim', () => {
    // "We hire remotely across EMEA" is a company-level generalisation; "Remote - US"
    // is specific to THIS req and is the truth about it. Unioning them would leave
    // EMEA in place and keep serving a US-only req to the audience.
    const elig = buildAtsEligibility({ regions: ['EMEA'] }, 'remote', 'Remote - US');
    expect(elig.regions).toEqual([]);
    expect(elig.countries).toEqual(['US']);
    const global = buildAtsEligibility({ globalRemote: true }, 'remote', 'Remote, Canada');
    expect(global.worldwide).toBe(false);
    expect(global.countries).toEqual(['CA']);
  });

  it('a BARE ADDRESS on a remote role is NOT a restriction', () => {
    // The §4d line: an office address says nothing about who may take a remote
    // role. These stay 'unknown' on purpose — 190 live rows, deliberately kept.
    for (const label of ['New York, NY', 'San Francisco, California', 'London']) {
      const elig = buildAtsEligibility({ visaSponsor: true }, 'remote', label);
      expect(elig.countries, label).toEqual([]);
      expect(elig.regions, label).toEqual([]);
    }
  });

  it('a remote label naming no country leaves the curated claim intact', () => {
    for (const label of ['Remote', 'Remote - EMEA', 'Remote (Anywhere)', null]) {
      const elig = buildAtsEligibility({ regions: ['EMEA'] }, 'remote', label);
      expect(elig.regions, String(label)).toEqual(['EMEA']);
      expect(elig.countries, String(label)).toEqual([]);
    }
  });

  it('does NOT fire on a non-remote role — §4d/§4e own those, via location.country', () => {
    for (const arrangement of ['on_site', 'hybrid', null]) {
      const elig = buildAtsEligibility(
        { visaSponsor: true },
        arrangement as 'on_site' | 'hybrid' | null,
        'Remote - US',
      );
      // Falls through to the unchanged sponsored branch.
      expect(elig.visa, String(arrangement)).toBe('sponsored');
      expect(elig.countries, String(arrangement)).toEqual([]);
    }
  });

  it('records a label restriction even with no curated hint at all', () => {
    const elig = buildAtsEligibility(undefined, 'remote', 'Remote - US');
    expect(elig.countries).toEqual(['US']);
    expect(elig.raw).toContain('label:remote-in US');
    // ...but an uncurated, unrestricted remote role stays fully neutral.
    expect(buildAtsEligibility(undefined, 'remote', 'Remote').countries).toEqual([]);
    expect(buildAtsEligibility(undefined, 'remote', 'Remote').visa).toBeNull();
  });
});

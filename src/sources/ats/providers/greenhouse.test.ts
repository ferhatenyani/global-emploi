import { describe, it, expect } from 'vitest';
import { normalizeGreenhouse } from './greenhouse';
import type { AtsCompany, GreenhouseResponse } from '../types';
import { expectCanonical } from '../../../../tests/helpers/canonical';
import fixture from '../../../../tests/fixtures/ats/greenhouse.json';

// A curated visa-sponsoring employer (eligibility comes from curation for ATS —
// the feed itself carries no visa/region field). On-site role at a visaSponsor
// must yield the location-independent 'sponsored' route.
const company: AtsCompany = {
  provider: 'greenhouse',
  slug: 'beispiel',
  name: 'Beispiel GmbH',
  eligibility: { visaSponsor: true },
};

const jobs = (fixture as GreenhouseResponse).jobs!;

describe('normalizeGreenhouse (ATS golden fixture)', () => {
  it('every job is a zod-valid CanonicalJob without lifecycle fields', () => {
    for (const raw of jobs) expectCanonical(normalizeGreenhouse(company, raw));
  });

  it('maps key fields; curated visaSponsor + non-remote → sponsored eligibility', () => {
    const job = normalizeGreenhouse(company, jobs[0]!);
    expect(job.title).toBe('Backend Engineer (Relocation)');
    expect(job.company).toBe('Beispiel GmbH');
    expect(job.source_name).toBe('ats');
    expect(job.source_external_id).toBe('greenhouse:beispiel:998877');
    expect(job.source_url).toContain('greenhouse.io');
    expect(job.category).toBe('Engineering');
    expect(job.is_remote).not.toBe('remote');
    // Curated sponsorship is the eligibility signal (location stays honest: not worldwide).
    expect(job.eligibility.visa).toBe('sponsored');
    expect(job.eligibility.worldwide).toBe(false);
    // The free-text board label is resolved to a physical country (§4d). This is
    // what the sponsored destination gate reads — "Berlin, Germany" → DE, which
    // is NOT a sponsor-target country, so this row is correctly out of scope.
    expect(job.location.city).toBe('Berlin, Germany');
    expect(job.location.country).toBe('DE');
  });

  it('quirk: Greenhouse content is double entity-encoded HTML, decoded twice to plain text', () => {
    const job = normalizeGreenhouse(company, jobs[0]!);
    expect(job.description).toBe('Join us on-site.');
  });

  it('ignores updated_at ("last edited") for posted_date — only first_published counts', () => {
    const job = normalizeGreenhouse(company, {
      id: 112233,
      title: 'Recently edited, long-published role',
      first_published: null as unknown as string | undefined,
      updated_at: '2026-06-29T12:00:00Z',
    });
    expect(job.posted_date).toBeNull();
    // …and a dateless req is dropped at the ATS seam (atsSource.run's filter), so it
    // can't pin itself in inventory: windowed source ⇒ the staleness sweep never gets it.
    expect([job].filter((j) => j.posted_date !== null)).toHaveLength(0);
  });

  it('remoteness reads structured fields only: "remote-first" prose keeps the sponsored verdict', () => {
    const job = normalizeGreenhouse(company, {
      id: 445566,
      title: 'Backend Engineer',
      location: { name: 'Berlin, Germany' },
      // Free description mentioning remoteness — must NOT drive is_remote.
      content: '&lt;p&gt;We have a remote-first culture, but this role is on-site.&lt;/p&gt;',
      first_published: '2026-06-01T00:00:00Z',
    });
    expect(job.is_remote).not.toBe('remote');
    // A false 'remote' would take the remote branch of buildAtsEligibility, which (no
    // globalRemote/regions/countries curated) yields UNKNOWN — losing the curated route.
    expect(job.eligibility.visa).toBe('sponsored');
    expect(job.eligibility.worldwide).toBe(false);
  });
});

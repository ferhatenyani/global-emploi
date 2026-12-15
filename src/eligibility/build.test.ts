import { describe, it, expect } from 'vitest';
import { buildRemoteBoardEligibility } from './build';

describe('buildRemoteBoardEligibility', () => {
  it('maps country and region labels through the dictionary, as before', () => {
    expect(buildRemoteBoardEligibility(['USA, Canada']).countries).toEqual(['US', 'CA']);
    expect(buildRemoteBoardEligibility(['EMEA']).regions).toEqual(['EMEA']);
    expect(buildRemoteBoardEligibility(['Worldwide']).worldwide).toBe(true);
  });

  it('treats a listing with no signal at all as worldwide', () => {
    expect(buildRemoteBoardEligibility([]).worldwide).toBe(true);
    expect(buildRemoteBoardEligibility([null, '', '  ']).worldwide).toBe(true);
  });

  /**
   * §4e — classifyLabels only knows COUNTRY and REGION names and drops the rest
   * ("never guessed"). A board stating its restriction as a CITY therefore
   * produced no facts, scored 'unknown', and was served to an audience that
   * plainly cannot take it (10 live remoteok rows, 2026-08-19). The city→ISO-2
   * answer already exists in src/location/'s curated gazetteer, so consult it —
   * but only as a SECOND pass, when the dictionary found nothing.
   */
  describe('gazetteer fallback for city labels', () => {
    it('resolves a city-only restriction to its country', () => {
      for (const [label, iso] of [
        ['Boston', 'US'],
        ['Redwood City', 'US'],
        ['New York City', 'US'],
        ['Toronto', 'CA'],
      ] as const) {
        expect(buildRemoteBoardEligibility([label]).countries, label).toEqual([iso]);
      }
    });

    it('does not second-guess a label the dictionary could already read', () => {
      // "United States" is authoritative; the fallback must not run at all.
      const elig = buildRemoteBoardEligibility(['United States']);
      expect(elig.countries).toEqual(['US']);
      // A worldwide/region claim likewise short-circuits the fallback.
      expect(buildRemoteBoardEligibility(['Worldwide']).countries).toEqual([]);
      expect(buildRemoteBoardEligibility(['EMEA']).countries).toEqual([]);
    });

    it('adds nothing for a non-place label', () => {
      for (const label of ['Remote', 'Anywhere in the metaverse', 'Hybrid', 'Distributed']) {
        expect(buildRemoteBoardEligibility([label]).countries, label).toEqual([]);
      }
    });

    it('KNOWN GAP: a two-letter country alias is invisible to the dictionary', () => {
      // "US / Canada" reads as CANADA-ONLY. Not caused by the fallback (which never
      // runs here — the dictionary did match something); the cause is that vocab.ts
      // knows ISO *names* ("United States") while the two-letter aliases ('us','uk')
      // live in the location-only alias table. ARCHITECTURE.md §4d records fixing
      // this exact bug for the PHYSICAL resolver on 2026-08-15; the CANDIDATE
      // vocabulary still has it.
      //
      // No serving impact for the Maghreb audience — US and CA are both out of
      // scope, so the row is 'ineligible' either way — which is why this is pinned
      // as a characterisation test rather than fixed opportunistically here. It
      // WOULD matter on an audience change, since the whole point of storing
      // audience-independent facts is that they survive one.
      expect(buildRemoteBoardEligibility(['US / Canada']).countries).toEqual(['CA']);
    });

    it('recovers meaning in BOTH directions — an audience city reads as open', () => {
      // The fallback is not a policy, it is label comprehension: it can widen as
      // well as narrow. "Casablanca" is a Maghreb restriction, correctly open.
      expect(buildRemoteBoardEligibility(['Casablanca']).countries).toEqual(['MA']);
    });

    it('preserves the raw label for audit either way', () => {
      expect(buildRemoteBoardEligibility(['Boston']).raw).toBe('Boston');
    });

    it('does not make a city label look unrestricted', () => {
      // The bug this closes: a label present but unmapped left worldwide=false and
      // NO countries, i.e. a geo-lock-free row that fell through to 'unknown'.
      const elig = buildRemoteBoardEligibility(['Boston']);
      expect(elig.worldwide).toBe(false);
      expect(elig.countries.length).toBeGreaterThan(0);
    });
  });
});

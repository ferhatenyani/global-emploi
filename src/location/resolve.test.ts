import { describe, expect, it } from 'vitest';
import { resolveJobCountry } from './resolve';

/**
 * The label shapes in this file are REAL — sampled from the live serving set
 * (ATS + Arbeitnow `city` values) rather than invented, so the resolver is
 * pinned against what the boards actually emit.
 */
describe('resolveJobCountry', () => {
  describe('sponsor-target countries resolve (the in-scope determination)', () => {
    it.each([
      ['Paris, France', 'FR'],
      ['Paris', 'FR'],
      ['Lyon', 'FR'],
      ['Sophia Antipolis', 'FR'],
      ['Issy-les-Moulineaux', 'FR'],
      ['Canada', 'CA'],
      ['Toronto', 'CA'],
      ['Vancouver, British Columbia', 'CA'],
      ['Montréal, Québec, Canada', 'CA'],
      ['Spain', 'ES'],
      ['Madrid', 'ES'],
      ['Barcelona, Spain', 'ES'],
      ['Milan', 'IT'],
      ['Milano, Italia', 'IT'],
      ['Rome, Italy', 'IT'],
      ['Brussels', 'BE'],
      ['Bruxelles, Belgique', 'BE'],
      ['Antwerp, Belgium', 'BE'],
      ['Sydney', 'AU'],
      ['Melbourne, Victoria, Australia', 'AU'],
      ['Sydney, New South Wales', 'AU'],
    ])('%s → %s', (label, expected) => {
      expect(resolveJobCountry(label)).toBe(expected);
    });
  });

  describe('out-of-scope countries resolve confidently (so the verdict is a real "no")', () => {
    it.each([
      ['United States', 'US'],
      ['San Francisco, California, United States', 'US'],
      ['New York, New York, USA', 'US'],
      ['Seattle, Washington, United States', 'US'],
      ['San Francisco Bay Area', 'US'],
      ['San Francisco, CA • New York, NY • United States', 'US'],
      ['New York, NY (HQ)', 'US'],
      ['London', 'GB'],
      ['London, UK', 'GB'],
      ['UK - London', 'GB'],
      ['London, England, United Kingdom', 'GB'],
      ['Moorgate London', 'GB'],
      ['London Office', 'GB'],
      ['London (hybrid)', 'GB'],
      ['Munich, Germany', 'DE'],
      ['Berlin', 'DE'],
      ['Singapore', 'SG'],
      ['Tokyo, Japan', 'JP'],
      ['Bangalore, India', 'IN'],
      ['Greece', 'GR'],
    ])('%s → %s', (label, expected) => {
      expect(resolveJobCountry(label)).toBe(expected);
    });
  });

  describe('non-places and empties stay null (→ "unknown" verdict, never dropped)', () => {
    it.each([
      ['Hybrid'],
      ['In-Office'],
      ['Distributed'],
      ['Remote'],
      ['Anywhere'],
      [''],
      ['   '],
    ])('%s → null', (label) => {
      expect(resolveJobCountry(label)).toBeNull();
    });

    it('null / undefined input', () => {
      expect(resolveJobCountry(null)).toBeNull();
      expect(resolveJobCountry(undefined)).toBeNull();
    });
  });

  describe('ambiguity is biased to null, never to a wrong confident verdict', () => {
    it('a genuinely multi-country posting resolves to null, not a coin flip', () => {
      expect(resolveJobCountry('Paris, France • London, UK')).toBeNull();
      expect(resolveJobCountry('Toronto, Canada / Sydney, Australia')).toBeNull();
    });

    it('bare names that straddle a target country are omitted from the gazetteer', () => {
      // Cambridge (UK / Massachusetts), Birmingham (UK / Alabama), Victoria
      // (BC Canada / AU state), Newcastle (UK / NSW). Guessing any of these
      // could delete a real in-scope job — see gazetteer.ts design rule 4.
      expect(resolveJobCountry('Cambridge')).toBeNull();
      expect(resolveJobCountry('Birmingham')).toBeNull();
      expect(resolveJobCountry('Victoria')).toBeNull();
      expect(resolveJobCountry('Newcastle')).toBeNull();
    });

    it('an explicit country disambiguates what a bare name could not', () => {
      expect(resolveJobCountry('Cambridge, United Kingdom')).toBe('GB');
      expect(resolveJobCountry('Cambridge, Massachusetts')).toBe('US');
      expect(resolveJobCountry('Victoria, British Columbia')).toBe('CA');
      expect(resolveJobCountry('Newcastle, Australia')).toBe('AU');
    });

    it('a subdivision outranks a city that would otherwise win', () => {
      // The city table maps `london` → GB; the authoritative pass sees `ontario`
      // first and pins Canada, which is the whole point of running subdivisions
      // ahead of cities.
      expect(resolveJobCountry('London, Ontario')).toBe('CA');
      expect(resolveJobCountry('London, Ontario, Canada')).toBe('CA');
    });

    it('the spelled-out city wins over the bare name it contains', () => {
      // "Santiago de Compostela" is three folded words — inside MAX_WINDOW — so
      // longest-match settles it before the descent can reach `santiago`, which
      // is omitted precisely because one of its readings is a destination market.
      expect(resolveJobCountry('Santiago de Compostela')).toBe('ES');
      expect(resolveJobCountry('Santiago de Compostela, Spain')).toBe('ES');
      expect(resolveJobCountry('Santiago')).toBeNull();
      expect(resolveJobCountry('Santiago, Chile')).toBe('CL');
    });
  });

  /**
   * The trap this whole code table exists for: dozens of US cities carry
   * European names, so reading "City, ST" on the city alone invents a sponsored
   * relocation that does not exist ("Melbourne, FL" → AU). See gazetteer.ts
   * design rule 6.
   */
  describe('"City, ST" — the subdivision code outranks the city name', () => {
    it.each([
      // A code with ONE claimant is authoritative: the city is simply overruled.
      ['Melbourne, FL', 'US'],
      ['Paris, TX', 'US'],
      ['Naples, FL', 'US'],
      ['Salamanca, NY', 'US'],
      ['Genoa, NV', 'US'],
      ['Hamilton, OH', 'US'],
      ['Toronto, OH', 'US'],
      ['Berlin, NH', 'US'],
      ['Dublin, OH', 'US'],
    ])('%s → %s (single-claimant code overrules the city)', (label, expected) => {
      expect(resolveJobCountry(label)).toBe(expected);
    });

    it.each([
      // A code with SEVERAL claimants cannot resolve, but it still vetoes a city
      // whose country none of its claimants can mean. Better an honest 'unknown'
      // than a confident relocation to Italy for a job in California.
      ['Venice, CA'],
      ['Valencia, CA'],
      ['Brisbane, CA'],
      ['Vancouver, WA'],
      ['Milan, TN'],
      ['Rome, GA'],
      ['Florence, SC'],
      ['Ottawa, IL'],
      ['Athens, GA'],
    ])('%s → null (multi-claimant code vetoes the city)', (label) => {
      expect(resolveJobCountry(label)).toBeNull();
    });

    it.each([
      // ...and corroborates the city it agrees with, which is the common case.
      ['Seattle, WA', 'US'],
      ['Perth, WA', 'AU'],
      ['San Jose, CA', 'US'],
      ['Vancouver, CA', 'CA'],
      ['Boston, MA', 'US'],
      ['Casablanca, MA', 'MA'],
      ['Tunis, TN', 'TN'],
      ['Berlin, DE', 'DE'],
      ['Amsterdam, NL', 'NL'],
      ['Lima, PE', 'PE'],
    ])('%s → %s (code corroborates the city)', (label, expected) => {
      expect(resolveJobCountry(label)).toBe(expected);
    });

    it.each([
      // The abbreviation is the far more common ATS form of the spelled-out
      // province the resolver already handled. London, Ontario is a real
      // Canadian tech market; so are Waterloo and Victoria.
      ['London, ON', 'CA'],
      ['Waterloo, ON', 'CA'],
      ['Victoria, BC', 'CA'],
      ['Vancouver, BC', 'CA'],
      ['Toronto, ON', 'CA'],
      ['Montréal, QC', 'CA'],
      ['Calgary, AB', 'CA'],
      ['Halifax, NS', 'CA'],
      ['Melbourne, VIC', 'AU'],
      ['Sydney, NSW', 'AU'],
      ['Canberra, ACT', 'AU'],
      ['Adelaide, SA', 'AU'],
    ])('%s → %s', (label, expected) => {
      expect(resolveJobCountry(label)).toBe(expected);
    });

    it('a code that also names a destination-market province never resolves alone', () => {
      // CT is Connecticut *and* Catania; MI is Michigan *and* Milano. Resolving
      // to the US claimant would delete a real Italian job — the same confident
      // lie as "Melbourne, FL" → AU, pointed the other way.
      expect(resolveJobCountry('Catania, CT')).toBeNull();
      expect(resolveJobCountry('Milano, MI')).toBeNull();
      // The spelled-out forms Italian boards actually emit still resolve.
      expect(resolveJobCountry('Milano, Italia')).toBe('IT');
      expect(resolveJobCountry('Catania, Sicilia')).toBe('IT');
      // ...and a US city carrying the same code is unaffected.
      expect(resolveJobCountry('Detroit, MI')).toBe('US');
    });

    it('codes match as a whole part only, never as a free-floating word', () => {
      // 'ok', 'or', 'in', 'me' and 'act' are ordinary English words; matching
      // them inside a window would resolve half the corpus to Oklahoma.
      expect(resolveJobCountry('Something OK here')).toBeNull();
      expect(resolveJobCountry('Remote or Hybrid')).toBeNull();
      expect(resolveJobCountry('Contract, ACT')).toBe('AU'); // ...but a whole part is a code
    });

    it('two codes naming two countries stay ambiguous, like any other label', () => {
      expect(resolveJobCountry('Toronto, ON; Austin, TX')).toBeNull();
    });
  });

  describe('matching discipline', () => {
    it('is exact on a folded key, never substring', () => {
      // The classic vocab.ts trap: "Niger" must not match inside "Nigeria".
      expect(resolveJobCountry('Nigeria')).toBe('NG');
      expect(resolveJobCountry('Niger')).toBe('NE');
    });

    it('folds diacritics and apostrophes', () => {
      expect(resolveJobCountry('Málaga')).toBe('ES');
      expect(resolveJobCountry('Köln')).toBe('DE');
      expect(resolveJobCountry("Côte d'Ivoire")).toBe('CI');
    });

    it('does not treat a bare hyphen as a separator', () => {
      // "Clermont-Ferrand" must survive as one name; "In-Office" must not split
      // into a word that accidentally matches something.
      expect(resolveJobCountry('Clermont-Ferrand')).toBe('FR');
      expect(resolveJobCountry('In-Office')).toBeNull();
    });

    it('location aliases resolve as a whole label or part', () => {
      expect(resolveJobCountry('US')).toBe('US');
      expect(resolveJobCountry('Remote, US')).toBe('US');
    });

    /**
     * An alias-spelled country must compete on the same footing as a vocab one.
     * While aliases were whole-part-only they were invisible inside a token
     * window, so a US+Canada posting resolved to CA — the one country the ISO
     * table happened to hold — while the syntactically identical "US / Canada"
     * correctly resolved to null. Labels below are verbatim from the live ATS
     * serving set (Coinbase/Stripe-style multi-office strings).
     */
    it('an alias country is seen inside a phrase, so multi-country labels stay null', () => {
      expect(resolveJobCountry('US / Canada')).toBeNull(); // was already null
      expect(
        resolveJobCountry('US-Chicago; US-Atlanta; US-Remote; Canada-Toronto; Canada-Remote'),
      ).toBeNull();
      expect(resolveJobCountry('Remote in the US, Remote in Canada')).toBeNull();
      expect(resolveJobCountry('Canada, US-Remote, Chicago, Atlanta')).toBeNull();
      // ...and the same asymmetry pointed at a destination market: an endonym
      // must not lose to the one country spelled the ISO way.
      expect(resolveJobCountry('Deutschland-Berlin, Paris France')).toBeNull();
    });

    it('a single-country label resolves through the alias instead of staying unknown', () => {
      // All live labels. Previously null: 'us' could only be read as a whole part.
      expect(resolveJobCountry('US-Remote')).toBe('US');
      expect(resolveJobCountry('Remote in the US')).toBe('US');
      expect(resolveJobCountry('US-SF')).toBe('US');
      expect(resolveJobCountry('US-Remote; US-Chicago; US-Atlanta')).toBe('US');
    });

    it('a longer window still wins, so the alias never fires inside a real place name', () => {
      // Whole-word exact keys + longest-match-first are what make a two-letter
      // alias safe as a free-floating word: 'us' can match neither a fragment
      // ("Belarus") nor a token a longer phrase already claimed.
      expect(resolveJobCountry('Belarus')).toBe('BY');
      expect(resolveJobCountry('US San Francisco')).toBe('US');
      expect(resolveJobCountry('Austin, TX')).toBe('US');
    });

    it('tolerates a pathological label without hanging', () => {
      const long = Array.from({ length: 500 }, (_, i) => `word${i}`).join(' ');
      expect(resolveJobCountry(long)).toBeNull();
    });
  });
});

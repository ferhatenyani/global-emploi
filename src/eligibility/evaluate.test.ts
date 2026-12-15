import { describe, it, expect } from 'vitest';
import {
  evaluateEligibility,
  UNKNOWN_ELIGIBILITY,
  type Audience,
  type EligibilityVerdict,
} from './evaluate';
import type { Eligibility, RemoteType } from '../types';

// Default served market (mirrors config.ts defaults — kept inline so the test
// has no env/config dependency).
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
// An alternate audience proves the verdict is audience-as-config, not baked in.
const NORTH_AMERICA: Audience = {
  countries: ['US', 'CA'],
  regions: ['NORTH_AMERICA', 'AMERICAS'],
  timezones: [-5, -6, -7, -8],
  sponsorCountries: ['US', 'CA'],
  allowUnresolvedSponsorCountry: false,
  serveCountries: ['US', 'CA'],
  countryGate: true,
};

/** Build an Eligibility, defaulting to the neutral UNKNOWN facts. */
function elig(partial: Partial<Eligibility>): Eligibility {
  return { ...UNKNOWN_ELIGIBILITY, ...partial };
}

interface Case {
  name: string;
  audience: Audience;
  eligibility: Eligibility;
  is_remote: RemoteType | null;
  /** Physical country of the job; only the sponsored branch reads it. */
  country?: string | null;
  expected: EligibilityVerdict;
}

const cases: Case[] = [
  // --- Visa override: sponsored still ignores the CANDIDATE's location (kept
  //     ABOVE the location check), but is now bounded by the JOB's country.
  {
    name: 'visa sponsored + disjoint region + on_site, job in FR → eligible (candidate location still moot)',
    audience: MAGHREB,
    eligibility: elig({ visa: 'sponsored', regions: ['NORTH_AMERICA'] }),
    is_remote: 'on_site',
    country: 'FR',
    expected: 'eligible',
  },

  // --- Location-open via each path, remote + not required_unknown → eligible.
  {
    name: 'worldwide + remote → eligible',
    audience: MAGHREB,
    eligibility: elig({ worldwide: true, visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'eligible',
  },
  {
    name: 'shared region (AFRICA) + remote → eligible',
    audience: MAGHREB,
    eligibility: elig({ regions: ['AFRICA'], visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'eligible',
  },
  {
    name: 'shared country (MA) + remote → eligible',
    audience: MAGHREB,
    eligibility: elig({ countries: ['MA'], visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'eligible',
  },
  {
    name: 'timezone-band overlap + remote → eligible',
    audience: MAGHREB,
    eligibility: elig({ timezones: [1], visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'eligible',
  },

  // --- Location-open + on_site, but visa not_required → eligible.
  {
    name: 'location-open + on_site + visa not_required → eligible',
    audience: MAGHREB,
    eligibility: elig({ worldwide: true, visa: 'not_required' }),
    is_remote: 'on_site',
    expected: 'eligible',
  },

  // --- Location-open but visa unknown → unknown (both required_unknown and bare null).
  {
    name: 'location-open + remote + required_unknown → unknown',
    audience: MAGHREB,
    eligibility: elig({ worldwide: true, visa: 'required_unknown' }),
    is_remote: 'remote',
    expected: 'unknown',
  },
  {
    name: 'location-open + on_site + visa null → unknown',
    audience: MAGHREB,
    eligibility: elig({ worldwide: true, visa: null }),
    is_remote: 'on_site',
    expected: 'unknown',
  },

  // --- Location closed + a stated, disjoint signal → confident ineligible.
  {
    name: 'disjoint region stated → ineligible',
    audience: MAGHREB,
    eligibility: elig({ regions: ['NORTH_AMERICA'], visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'ineligible',
  },
  {
    name: 'disjoint country stated → ineligible',
    audience: MAGHREB,
    eligibility: elig({ countries: ['US'], visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'ineligible',
  },

  // --- No signal at all → unknown (never dropped).
  {
    name: 'no signal (UNKNOWN_ELIGIBILITY) → unknown',
    audience: MAGHREB,
    eligibility: UNKNOWN_ELIGIBILITY,
    is_remote: 'remote',
    expected: 'unknown',
  },

  // --- Audience-as-config: the same facts flip with the served audience.
  {
    name: 'AFRICA region is ineligible for a North America audience',
    audience: NORTH_AMERICA,
    eligibility: elig({ regions: ['AFRICA'], visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'ineligible',
  },
  {
    name: 'US country is eligible for a North America audience',
    audience: NORTH_AMERICA,
    eligibility: elig({ countries: ['US'], visa: 'not_required' }),
    is_remote: 'remote',
    expected: 'eligible',
  },
];

describe('evaluateEligibility (branch-by-branch)', () => {
  it.each(cases)('$name', ({ audience, eligibility, is_remote, country, expected }) => {
    expect(
      evaluateEligibility(audience, {
        eligibility,
        is_remote,
        location: { country: country ?? null },
      }),
    ).toBe(expected);
  });

  it('no-signal eligibility is never judged ineligible for either audience', () => {
    for (const audience of [MAGHREB, NORTH_AMERICA]) {
      const verdict = evaluateEligibility(audience, {
        eligibility: UNKNOWN_ELIGIBILITY,
        is_remote: 'remote',
        location: { country: null },
      });
      expect(verdict).toBe('unknown');
      expect(verdict).not.toBe('ineligible');
    }
  });
});

/**
 * The visa-sponsored destination gate (ARCHITECTURE.md §4d). The client's rule:
 * the six-country constraint applies to the RELOCATION route only — remote
 * listings are untouched, whatever country they came from AND whatever `visa`
 * they carry. These cases pin the rule against synthetic facts; the facts the
 * real normalizers emit are pinned in sponsored-gate.contract.test.ts.
 */
describe('evaluateEligibility — sponsored destination gate', () => {
  const sponsored = (country: string | null, is_remote: RemoteType | null = 'on_site') => ({
    eligibility: elig({ visa: 'sponsored' }),
    is_remote,
    location: { country },
  });

  it.each([
    ['CA', 'eligible'],
    ['FR', 'eligible'],
    ['IT', 'eligible'],
    ['BE', 'eligible'],
    ['AU', 'eligible'],
    ['ES', 'eligible'],
  ] as const)('a sponsored job in %s is served', (country, expected) => {
    expect(evaluateEligibility(MAGHREB, sponsored(country))).toBe(expected);
  });

  it.each(['US', 'GB', 'DE', 'SG', 'JP', 'IN', 'IE'])(
    'a sponsored job in %s is now ineligible (was eligible before the gate)',
    (country) => {
      expect(evaluateEligibility(MAGHREB, sponsored(country))).toBe('ineligible');
    },
  );

  it('country comparison is case-insensitive (defence in depth behind the schema)', () => {
    // JobLocationSchema now pins /^[A-Z]{2}$/, so lower case cannot reach here
    // through the pipeline. The rule still normalizes, because it is ALSO the
    // spec the SQL mirror is written against and that side reads jobs.country
    // directly — see the normalization-contract block below.
    expect(evaluateEligibility(MAGHREB, sponsored('fr'))).toBe('eligible');
    expect(evaluateEligibility(MAGHREB, sponsored('Fr'))).toBe('eligible');
  });

  /**
   * NORMALIZATION CONTRACT — what `audience_verdict_of` in migration 0038 has to
   * reproduce, byte for byte.
   *
   * 0037 mirrored `raw.trim()` with a bare `btrim()`, which strips U+0020 and
   * nothing else, while JS strips all of ECMA-262 WhiteSpace + LineTerminator.
   * Eight of nine whitespace forms disagreed: '\tFR' was 'eligible' here and
   * 'ineligible' there. These cases are the list the SQL `ws` constant is built
   * from — if one is added here, add the code point there too.
   */
  describe('country normalization (the TS side of the SQL mirror)', () => {
    // U+0009..U+000D, U+0020, U+00A0, U+1680, U+2000..U+200A, U+2028, U+2029,
    // U+202F, U+205F, U+3000, U+FEFF.
    const WHITESPACE = [
      '\u0009', '\u000A', '\u000B', '\u000C', '\u000D', '\u0020',
      '\u00A0', '\u1680',
      '\u2000', '\u2001', '\u2002', '\u2003', '\u2004', '\u2005',
      '\u2006', '\u2007', '\u2008', '\u2009', '\u200A',
      '\u2028', '\u2029', '\u202F', '\u205F', '\u3000', '\uFEFF',
    ];

    it.each(WHITESPACE.map((ws) => [JSON.stringify(ws)] as const))(
      'surrounding whitespace %s does not change a destination country',
      (escaped) => {
        const ws = JSON.parse(escaped) as string;
        expect(evaluateEligibility(MAGHREB, sponsored(`${ws}FR${ws}`))).toBe('eligible');
        expect(evaluateEligibility(MAGHREB, sponsored(`${ws}US${ws}`))).toBe('ineligible');
      },
    );

    it.each(WHITESPACE.map((ws) => [JSON.stringify(ws)] as const))(
      'an all-whitespace country %s is UNRESOLVED, not a country',
      (escaped) => {
        const ws = JSON.parse(escaped) as string;
        const lenient: Audience = { ...MAGHREB, allowUnresolvedSponsorCountry: true };
        // The distinction only becomes visible in lenient mode: strict answers
        // 'ineligible' either way, which is how 0037's bug stayed invisible.
        expect(evaluateEligibility(lenient, sponsored(ws))).toBe('unknown');
        expect(evaluateEligibility(MAGHREB, sponsored(ws))).toBe('ineligible');
      },
    );
  });

  it('an unresolved country is ineligible by default (strict)', () => {
    expect(evaluateEligibility(MAGHREB, sponsored(null))).toBe('ineligible');
    expect(evaluateEligibility(MAGHREB, sponsored(''))).toBe('ineligible');
  });

  it('SPONSOR_ALLOW_UNRESOLVED_COUNTRY holds unresolved as unknown instead', () => {
    const lenient: Audience = { ...MAGHREB, allowUnresolvedSponsorCountry: true };
    expect(evaluateEligibility(lenient, sponsored(null))).toBe('unknown');
    // Still never widens a RESOLVED out-of-scope country.
    expect(evaluateEligibility(lenient, sponsored('US'))).toBe('ineligible');
  });

  it('the destination list is config, not baked in', () => {
    const usOnly: Audience = { ...MAGHREB, sponsorCountries: ['US'] };
    expect(evaluateEligibility(usOnly, sponsored('US'))).toBe('eligible');
    expect(evaluateEligibility(usOnly, sponsored('FR'))).toBe('ineligible');
  });

  it('a REMOTE listing that ALSO carries visa:sponsored skips the gate', () => {
    // The bug this branch shipped with. `visa` and `is_remote` are independent
    // axes and 'remote' + 'sponsored' is a LIVE combination (Arbeitnow surfaces
    // the same slug in both its ?remote=true and ?visa_sponsorship=true views,
    // and the sponsored tag wins the dedup). Judging such a row by the employer's
    // office country made a fully-remote, worldwide listing 'ineligible' — and
    // with INGEST_ELIGIBILITY_FILTER on, dropped before the write.
    const remoteSponsored = {
      eligibility: elig({ worldwide: true, visa: 'sponsored' }),
      is_remote: 'remote' as RemoteType,
    };
    // 'DE' and null are precisely the two shapes the live Arbeitnow rows have.
    for (const country of ['DE', 'US', 'JP', null, '', 'FR']) {
      expect(evaluateEligibility(MAGHREB, { ...remoteSponsored, location: { country } })).toBe(
        'eligible',
      );
    }
  });

  it('HYBRID and on_site sponsored jobs stay gated (relocation is real there)', () => {
    for (const arrangement of ['hybrid', 'on_site', null] as const) {
      expect(evaluateEligibility(MAGHREB, sponsored('DE', arrangement))).toBe('ineligible');
      expect(evaluateEligibility(MAGHREB, sponsored('FR', arrangement))).toBe('eligible');
    }
  });

  /**
   * The invariant, stated as a PROPERTY rather than as prose: for a fully-remote
   * row, the verdict may not depend on either gate input (the job's country or
   * the destination list). Any future edit that lets the gate reach remote rows
   * fails here regardless of which `visa` value a normalizer happens to emit —
   * which is the part the original "remote is untouched by construction" claim
   * left unenforced.
   */
  it('PROPERTY: the gate inputs cannot change a remote listing’s verdict', () => {
    const facts: Eligibility[] = [
      elig({ worldwide: true, visa: 'sponsored' }),
      elig({ worldwide: true, visa: 'not_required' }),
      elig({ regions: ['EMEA'], visa: 'sponsored' }),
      elig({ countries: ['DZ'], visa: 'sponsored' }),
      elig({ regions: ['NORTH_AMERICA'], visa: 'sponsored' }),
      elig({ timezones: [1], visa: 'sponsored' }),
      elig({ visa: 'sponsored' }),
      elig({ visa: 'required_unknown' }),
      UNKNOWN_ELIGIBILITY,
    ];
    for (const eligibility of facts) {
      const job = { eligibility, is_remote: 'remote' as RemoteType };
      const baseline = evaluateEligibility(MAGHREB, { ...job, location: { country: null } });
      for (const country of ['FR', 'DE', 'US', 'ca', '', null]) {
        for (const sponsorCountries of [['CA'], ['DE'], ['FR', 'ES'], ['ZZ']]) {
          for (const allowUnresolvedSponsorCountry of [true, false]) {
            expect(
              evaluateEligibility(
                { ...MAGHREB, sponsorCountries, allowUnresolvedSponsorCountry },
                { ...job, location: { country } },
              ),
            ).toBe(baseline);
          }
        }
      }
    }
  });

  it('REMOTE listings are completely untouched by the gate', () => {
    // A worldwide remote job hosted in an out-of-scope country stays eligible
    // exactly as before.
    const remoteWorldwide = {
      eligibility: elig({ worldwide: true, visa: 'not_required' }),
      is_remote: 'remote' as RemoteType,
    };
    for (const country of ['US', 'DE', null, 'FR']) {
      expect(evaluateEligibility(MAGHREB, { ...remoteWorldwide, location: { country } })).toBe(
        'eligible',
      );
    }
    // …and a region-open remote job (the ats EMEA route) likewise.
    const emeaRemote = {
      eligibility: elig({ regions: ['EMEA'], visa: 'not_required' }),
      is_remote: 'remote' as RemoteType,
    };
    for (const country of ['US', 'DE', null]) {
      expect(evaluateEligibility(MAGHREB, { ...emeaRemote, location: { country } })).toBe(
        'eligible',
      );
    }
  });

  it('a non-sponsored on_site job in a destination country is NOT promoted', () => {
    // The gate only ever NARROWS. Sitting in France does not make an on-site
    // job with no visa signal reachable for a candidate in Algeria.
    expect(
      evaluateEligibility(MAGHREB, {
        eligibility: UNKNOWN_ELIGIBILITY,
        is_remote: 'on_site',
        location: { country: 'FR' },
      }),
    ).toBe('unknown');
    expect(
      evaluateEligibility(MAGHREB, {
        eligibility: elig({ countries: ['FR'], visa: 'not_required' }),
        is_remote: 'on_site',
        location: { country: 'FR' },
      }),
    ).toBe('ineligible');
  });
});

/**
 * §4e — the out-of-scope country gate for UNCLAIMED listings.
 *
 * Origin (2026-08-19 audit, live 6-source corpus): 761 of 2,571 served rows were
 * physically US, 751 of them `ats` rows that ALREADY carried country='US'. The
 * §4d gate reads location.country only on the sponsored+non-remote branch, so
 * every other route ignored the column and those rows were served as 'unknown'.
 */
describe('evaluateEligibility — §4e out-of-scope country gate', () => {
  const unclaimed = { eligibility: UNKNOWN_ELIGIBILITY, is_remote: 'on_site' as RemoteType };

  it('an unclaimed on-site job in an out-of-scope country is ineligible', () => {
    for (const country of ['US', 'DE', 'GB', 'IN', 'JP']) {
      expect(evaluateEligibility(MAGHREB, { ...unclaimed, location: { country } })).toBe(
        'ineligible',
      );
    }
  });

  it('an unclaimed on-site job in a SERVED country stays unknown, never promoted', () => {
    // Both halves of the default serve set: the audience's own countries and the
    // sponsored destinations. The gate NARROWS only — being in France cannot make
    // an on-site job with no visa signal reachable from Algiers.
    for (const country of ['MA', 'DZ', 'TN', 'FR', 'CA', 'ES', 'IT', 'BE', 'AU']) {
      expect(evaluateEligibility(MAGHREB, { ...unclaimed, location: { country } })).toBe('unknown');
    }
  });

  it('an unresolved country stays unknown — absence of a place is not evidence', () => {
    // Recoverable by a gazetteer fix + recompute; a dropped row is not (§4b).
    for (const country of [null, '', '   ']) {
      expect(evaluateEligibility(MAGHREB, { ...unclaimed, location: { country } })).toBe('unknown');
    }
  });

  it('country is compared case- and whitespace-insensitively, as §4d does', () => {
    expect(evaluateEligibility(MAGHREB, { ...unclaimed, location: { country: ' fr ' } })).toBe(
      'unknown',
    );
    // Built from char codes so the assertion cannot be mangled by an editor or a
    // codegen step stripping escapes — these are the exact code points .trim() eats.
    const tab = String.fromCharCode(9);
    const lf = String.fromCharCode(10);
    expect(
      evaluateEligibility(MAGHREB, { ...unclaimed, location: { country: tab + 'us' + lf } }),
    ).toBe('ineligible');
  });

  it('PROPERTY: the §4e gate cannot move a REMOTE listing, whatever its country', () => {
    // The §4d category error, restated for this gate: a remote role is worked from
    // where the candidate already lives, so its label is the EMPLOYER's address.
    // A genuine residency restriction arrives on the candidate axis instead
    // (buildAtsEligibility reads "Remote - US" into eligibility.countries).
    const facts = [
      UNKNOWN_ELIGIBILITY,
      elig({ visa: 'required_unknown' }),
      elig({ visa: 'not_required' }),
      elig({ worldwide: true, visa: 'not_required' }),
      elig({ regions: ['EMEA'], visa: 'not_required' }),
    ];
    for (const eligibility of facts) {
      const job = { eligibility, is_remote: 'remote' as RemoteType };
      const baseline = evaluateEligibility(MAGHREB, { ...job, location: { country: null } });
      for (const country of ['US', 'DE', 'FR', 'MA', 'ZZ', '', null]) {
        expect(
          evaluateEligibility(MAGHREB, { ...job, location: { country } }),
          `remote row moved by §4e for country=${country}`,
        ).toBe(baseline);
      }
    }
  });

  it('PROPERTY: the gate only ever narrows — it never turns anything eligible', () => {
    const facts = [
      UNKNOWN_ELIGIBILITY,
      elig({ visa: 'required_unknown' }),
      elig({ worldwide: true }),
      elig({ countries: ['FR'] }),
      elig({ regions: ['EUROPE'] }),
    ];
    for (const eligibility of facts) {
      for (const is_remote of ['on_site', 'hybrid', 'remote', null] as (RemoteType | null)[]) {
        const gateOff = evaluateEligibility(
          { ...MAGHREB, countryGate: false },
          { eligibility, is_remote, location: { country: null } },
        );
        for (const country of ['US', 'FR', 'MA', null]) {
          const gated = evaluateEligibility(MAGHREB, { eligibility, is_remote, location: { country } });
          if (gateOff === 'eligible') expect(gated).toBe('eligible');
          if (gated === 'eligible') expect(gateOff).toBe('eligible');
        }
      }
    }
  });

  it('a stated openness claim is judged on the claim, not on the country', () => {
    // The 74 live EMEA-asserted remote roles at US employers — the rows this gate
    // must NOT touch. They answer 'eligible' before the gate is ever consulted.
    expect(
      evaluateEligibility(MAGHREB, {
        eligibility: elig({ regions: ['EMEA'], visa: 'not_required' }),
        is_remote: 'remote',
        location: { country: 'US' },
      }),
    ).toBe('eligible');
  });

  it('countryGate=false reproduces the pre-§4e verdict exactly', () => {
    const job = { ...unclaimed, location: { country: 'US' } };
    expect(evaluateEligibility(MAGHREB, job)).toBe('ineligible');
    expect(evaluateEligibility({ ...MAGHREB, countryGate: false }, job)).toBe('unknown');
  });

  it('an ABSENT countryGate fails SAFE (gate on), because tsc never sees the fixtures', () => {
    // tsconfig.json excludes *.test.ts and vitest transpiles without typechecking,
    // so an Audience missing this field is invisible to both. Defaulting it off
    // would let a stale fixture silently disable the serving-set gate and stay green.
    const noFlag = { ...MAGHREB } as Partial<Audience> as Audience;
    delete (noFlag as { countryGate?: boolean }).countryGate;
    expect(evaluateEligibility(noFlag, { ...unclaimed, location: { country: 'US' } })).toBe(
      'ineligible',
    );
  });

  it('an empty serveCountries RAISES rather than condemning every unclaimed row', () => {
    // Same stance as recompute_audience_verdict's 22023 guard (0037): a parameter
    // whose bad value would quietly destroy a whole route must fail loud.
    expect(() =>
      evaluateEligibility(
        { ...MAGHREB, serveCountries: [] },
        { ...unclaimed, location: { country: 'US' } },
      ),
    ).toThrow(/serveCountries/);
    // ...but not when the gate is deliberately off, or when there is nothing to judge.
    expect(() =>
      evaluateEligibility(
        { ...MAGHREB, serveCountries: [], countryGate: false },
        { ...unclaimed, location: { country: 'US' } },
      ),
    ).not.toThrow();
    expect(() =>
      evaluateEligibility(
        { ...MAGHREB, serveCountries: [] },
        { ...unclaimed, location: { country: null } },
      ),
    ).not.toThrow();
  });
});

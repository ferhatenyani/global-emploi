/**
 * The eligibility decision rule — ONE place. Given an audience (who we want to
 * serve) and a job's `eligibility` facts, decide whether the job is open to that
 * audience: "eligible" | "ineligible" | "unknown".
 *
 * The audience is data (config-driven, see src/config.ts), not code, so serving
 * Morocco-only or "all of Africa" later is a config change, not a re-ingest: the
 * audience-independent FACTS (worldwide/regions/countries/timezones/visa) are
 * what's stored; the verdict is just this function applied to them.
 *
 * This predicate is mirrored in SQL (supabase/migrations/0009, latest
 * redefinition `0038`, `audience_verdict_of`) so a future audience change can
 * recompute stored verdicts in-place. THIS TS FUNCTION IS CANONICAL — if the two
 * ever diverge, fix the SQL to match here. The rule is deliberately tiny (set
 * intersection + a visa branch) to keep that mirror cheap and reviewable.
 *
 * The rule reads TWO axes off a job, and keeping them straight is the whole
 * design (ARCHITECTURE.md §4b/§4d/§4e):
 *   - `eligibility.*`     WHO may take the job (candidate restriction)
 *   - `location.country`  WHERE the job physically sits
 *
 * `location.country` is consulted on exactly TWO branches, and the difference
 * between them is the thing to hold on to:
 *   §4d  visa='sponsored' AND NOT remote — the relocation route. The candidate's
 *        own country is moot, but the DESTINATION must be one we serve.
 *   §4e  the 'unknown' exits — the listing said nothing about who may take it,
 *        so the only fact left is where it sits. Narrows only, never promotes,
 *        and never runs on a row that stated its own openness (those returned
 *        above). This is what stops a "Remote - US" listing from being served to
 *        Casablanca purely because nobody wrote down a restriction.
 * Everything else is judged on the candidate axis alone.
 */
import type { Eligibility, RemoteType } from '../types';

export type EligibilityVerdict = 'eligible' | 'ineligible' | 'unknown';

/** Who the board is being served to. Tokens are uppercase (REGION_TOKENS / ISO-2). */
export interface Audience {
  /** ISO 3166-1 alpha-2 candidate countries we want to reach (e.g. DZ, MA, TN). */
  countries: string[];
  /** Supra-region tokens we accept (e.g. WORLDWIDE, AFRICA, MENA, EMEA). */
  regions: string[];
  /** Accepted UTC offset band for the soft timezone signal (default Maghreb [0,1,2,3]). */
  timezones: number[];
  /**
   * Destination markets a VISA-SPONSORED job must physically sit in (ISO-2).
   * Applies to the relocation route ONLY — see the `sponsored` branch below.
   */
  sponsorCountries: string[];
  /**
   * Keep a sponsored job whose physical country could not be resolved as
   * 'unknown' (visible, never claimed) instead of 'ineligible'. Default false.
   */
  allowUnresolvedSponsorCountry: boolean;
  /**
   * §4e. Countries a job may physically sit in for us to serve it when the
   * listing makes NO claim about who may take it. Consulted ONLY to narrow an
   * otherwise-'unknown' verdict — never to promote, and never against a job that
   * states its own openness. Default = audience.countries ∪ sponsorCountries.
   */
  serveCountries: string[];
  /** Kill switch for the §4e gate. False reproduces pre-§4e verdicts exactly. */
  countryGate: boolean;
}

/**
 * Neutral eligibility for sources we haven't taught the model yet (the dormant
 * non-remote boards). All facts empty + no worldwide flag ⇒ the predicate
 * returns "unknown", which is never dropped by the ingest gate. Safe default.
 */
export const UNKNOWN_ELIGIBILITY: Eligibility = {
  worldwide: false,
  regions: [],
  countries: [],
  timezones: null,
  visa: null,
  raw: null,
};

function intersects<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.some((x) => b.includes(x));
}

/**
 * Normalize a stored country to the comparison form. Shared by BOTH gates so the
 * §4d and §4e branches can never disagree about what counts as blank — and so
 * the SQL mirror has exactly one rule to copy (`ws` in audience_verdict_of).
 * `.trim()` strips all of ECMA-262 WhiteSpace + LineTerminator; widen the SQL
 * set too if you ever widen this.
 */
function normalizeCountry(raw: string | null): string | null {
  return raw && raw.trim() ? raw.trim().toUpperCase() : null;
}

/**
 * §4e — the out-of-scope gate for UNCLAIMED listings that require PRESENCE.
 *
 * Called only where the rule was about to answer 'unknown', i.e. the listing
 * gave us NOTHING about who may take it: not worldwide, no region, no country,
 * no usable timezone. For such a row the single fact we do hold is where it
 * physically sits, so that is what decides it: somewhere we serve ⇒ keep it
 * visible as 'unknown'; somewhere we do not ⇒ a confident 'ineligible'.
 *
 * TWO GUARDS keep this from re-introducing §4d's category error, and BOTH matter:
 *
 *  1. It runs only on the 'unknown' exits — the verdicts we were about to hand
 *     back as "we cannot tell". Any row the rule can actually answer has already
 *     returned 'eligible' or 'ineligible' above, so the gate only ever sharpens a
 *     NON-answer; it cannot overturn an answer. The 74 live EMEA-asserted remote
 *     roles at US employers return 'eligible' above and never reach here.
 *
 *     Note this is about the VERDICT, not about whether the row said anything: a
 *     worldwide-but-on-site row with an unclear visa is still an 'unknown' exit,
 *     and it is correctly gated. "Open to anyone" plus "be in this office" plus
 *     "we don't know about the visa" is not a job our audience can take, and the
 *     country is what settles it.
 *
 *  2. It runs only where the candidate must BE there (`requiresPresence`, the
 *     same `is_remote !== 'remote'` guard §4d uses). A remote role is worked from
 *     where the candidate already lives, so its label is the EMPLOYER's address
 *     and says nothing about who may take it — judging "Remote / New York, NY" by
 *     'US' is exactly the mistake §4d exists to prevent, claim or no claim.
 *     A remote listing that genuinely restricts residency ("Remote - US") states
 *     that on the CANDIDATE axis instead: buildAtsEligibility reads it off the
 *     label into eligibility.countries, where the ordinary geo-lock rule closes
 *     it. That is the right seam for it — a fact about the listing, not a policy.
 *
 * It also only ever NARROWS. Sitting in France cannot promote a row to
 * 'eligible'; the strongest thing an in-scope country does is leave the verdict
 * where it already was.
 *
 * An unresolved country stays 'unknown' — absence of a location is not evidence
 * of being out of scope, and it is recoverable by a gazetteer fix + recompute,
 * which a dropped row is not (§4b, one-way lean).
 */
function unknownUnlessOutOfScope(
  audience: Audience,
  jobCountry: string | null,
  requiresPresence: boolean,
): EligibilityVerdict {
  // Only an EXPLICIT false disables the gate. An Audience that simply forgot the
  // field must fail SAFE (gate on), not fail OPEN — `tsconfig.json` excludes
  // *.test.ts from tsc and vitest transpiles without typechecking, so an
  // under-specified Audience is invisible to both. Defaulting the other way let
  // a stale fixture turn the serving-set gate off and still go green.
  if (audience.countryGate === false) return 'unknown';
  if (!requiresPresence) return 'unknown';
  if (jobCountry === null) return 'unknown';
  // An empty/absent serve list would read as "no country qualifies" and mark
  // every unclaimed row ineligible — the same footgun recompute_audience_verdict
  // raises 22023 for (0037). A parameter whose bad value would quietly destroy a
  // whole route must RAISE, not degrade.
  const serve = audience.serveCountries;
  if (!serve || serve.length === 0) {
    throw new Error(
      'evaluateEligibility: audience.serveCountries must list at least one ISO 3166-1 alpha-2 ' +
        'country. An empty list marks every unclaimed listing ineligible. Set AUDIENCE_SERVE_COUNTRIES ' +
        'or pass audience.countryGate=false to disable the §4e gate deliberately.',
    );
  }
  return serve.includes(jobCountry) ? 'unknown' : 'ineligible';
}

export function evaluateEligibility(
  audience: Audience,
  job: {
    eligibility: Eligibility;
    is_remote: RemoteType | null;
    /** Physical location of the job. Only `country` is consulted, and only on
     *  the sponsored branch — see below. Required (not optional) so a caller
     *  cannot silently skip the country gate by omitting it. */
    location: { country: string | null };
  },
): EligibilityVerdict {
  const e = job.eligibility;

  // ---- The relocation route (ARCHITECTURE §4c + §4d) ----------------------
  // A 'sponsored' job means the employer relocates and sponsors a foreign hire,
  // so the CANDIDATE's home region/country is irrelevant. That part is unchanged
  // and is why this branch still sits ABOVE the location check.
  //
  // What IS constrained is the JOB's own country. "Candidate location is moot"
  // was never meant to imply "any destination on earth qualifies" — the board
  // serves a specific set of destination markets, so a sponsored job is served
  // only if it physically sits in one of them (AUDIENCE_SPONSOR_COUNTRIES).
  //
  // ...but ONLY WHERE RELOCATION ACTUALLY HAPPENS. A fully-remote listing is
  // worked from where the candidate already lives, so the employer's office
  // country says nothing about whether they can take it, and bounding it by that
  // country is a category error — a remote role at a Berlin employer who also
  // sponsors visas would be judged by "DE ∉ {CA,FR,IT,BE,AU,ES}" and dropped.
  // `visa` and `is_remote` are INDEPENDENT axes: `remote` + `sponsored` is a real
  // combination (Arbeitnow surfaces the same slug in both its ?remote=true and
  // ?visa_sponsorship=true views, and the sponsored tag wins the dedup), so the
  // exemption is enforced here, in the one canonical rule, rather than asserted
  // as an invariant each normalizer has to keep. Remote rows fall through to the
  // location logic below and are judged exactly as they were before this gate.
  //
  // 'hybrid'/'on_site'/unknown DO still require presence in the destination, so
  // they stay gated.
  //
  // An unresolved country (src/location/ returns null for "Hybrid",
  // "Distributed", or a missing label) is NOT evidence of being in scope, so the
  // strict default calls it 'ineligible'. Flip
  // SPONSOR_ALLOW_UNRESOLVED_COUNTRY=true to hold those as 'unknown' instead
  // while the gazetteer is tuned.
  const requiresRelocation = job.is_remote !== 'remote';
  if (e.visa === 'sponsored' && requiresRelocation) {
    // Normalize blank → null so this agrees with the SQL mirror. Without the
    // trim, `country: ''` would be a country here and a NULL there — the two
    // would disagree on exactly the rows a bad normalizer produces.
    //
    // `.trim()` strips ALL of ECMA-262 WhiteSpace + LineTerminator, not just
    // U+0020. The SQL mirror has to strip the same set explicitly: 0037 shipped
    // a bare btrim(), which defaults to spaces only, so '\tFR' was a country
    // there and 'FR' here. Migration 0038 passes the full set. If you ever widen
    // what counts as blank here, widen `ws` in audience_verdict_of to match.
    const jobCountry = normalizeCountry(job.location.country);
    if (jobCountry === null) {
      return audience.allowUnresolvedSponsorCountry ? 'unknown' : 'ineligible';
    }
    return audience.sponsorCountries.includes(jobCountry) ? 'eligible' : 'ineligible';
  }

  // Is the candidate-location side open to this audience? An explicit geographic
  // lock (a stated region or country) is AUTHORITATIVE; the timezone band is only
  // a SOFT FALLBACK consulted when the job names no such lock.
  //
  // worldwide / region-overlap / country-overlap are hard, co-equal "open" signals.
  // The timezone overlap is consulted ONLY when `!hasGeoLock` — otherwise a job
  // explicitly restricted to e.g. France-only (countries:['FR'], UTC+1) would be
  // re-admitted by the audience band [0,1,2,3] purely because +1 overlaps it, even
  // though FR is disjoint from the audience's countries. Gating tz on the absence
  // of a geo lock removes exactly that re-admission: a stated-but-disjoint country/
  // region now stays closed (→ ineligible below), while tz-only jobs (no geo lock)
  // and audience-country/region jobs are unchanged.
  const hasGeoLock = e.regions.length > 0 || e.countries.length > 0;
  const geoOpen =
    e.worldwide ||
    intersects(e.regions, audience.regions) ||
    intersects(e.countries, audience.countries);
  const tzOpen = e.timezones != null && intersects(e.timezones, audience.timezones);
  const locationOpen = geoOpen || (!hasGeoLock && tzOpen);

  if (locationOpen) {
    // Remote (or anything not strictly on-site) with a known-OK visa: eligible.
    // This is also where remote + 'sponsored' lands after skipping the gate: a
    // worldwide remote row is 'eligible' here, exactly as it was pre-gate.
    if (job.is_remote !== 'on_site' && e.visa !== 'required_unknown') return 'eligible';
    // Otherwise an on-site role whose visa is genuinely not needed (on-site
    // 'sponsored' is already handled above); an unknown visa stays "unknown".
    if (e.visa === 'not_required') return 'eligible';
    // On-site, visa unclear. The candidate would have to BE there, so §4e's
    // question — do we serve that country at all? — is the right one to ask.
    return unknownUnlessOutOfScope(
      audience,
      normalizeCountry(job.location.country),
      job.is_remote !== 'remote',
    );
  }

  // Location side is closed. A stated-but-disjoint region/country signal is a
  // confident "no"; absence of any signal is "we don't know" — and THAT is the
  // exit §4e narrows: the listing claimed nothing, so where it sits decides.
  if (e.regions.length > 0 || e.countries.length > 0) return 'ineligible';
  return unknownUnlessOutOfScope(
    audience,
    normalizeCountry(job.location.country),
    job.is_remote !== 'remote',
  );
}

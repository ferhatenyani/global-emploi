/**
 * Resolve a job's PHYSICAL country from a source's free-text location label.
 *
 * ATS (Greenhouse/Lever/Ashby) and Arbeitnow state where a job sits as one
 * unstructured string and nothing else. Every normalizer used to write
 * `country: null` with the comment "not reliably derivable from a city name".
 * The visa-sponsored country gate (src/eligibility/evaluate.ts) needs that
 * country, so this module makes it derivable for a CURATED set of places and
 * honestly `null` everywhere else.
 *
 * WHAT THE REAL LABELS LOOK LIKE (sampled live from the serving set)
 *   "Paris, France"                              → FR
 *   "Seattle, Washington, United States"         → US
 *   "San Francisco, CA • New York, NY • United States" → US
 *   "London, England, United Kingdom"            → GB
 *   "UK - London"                                → GB
 *   "Moorgate London"                            → GB   (token-window match)
 *   "London, Ontario"                            → CA   (subdivision outranks city)
 *   "Toronto"                                    → CA
 *   "Hybrid" / "In-Office" / "Distributed"       → null (not places at all)
 *   "Remote"                                     → null
 *
 * TWO-PASS DESIGN
 *   Pass 1 (AUTHORITATIVE) — country names (vocab.ts's ISO table plus the
 *     location-only aliases below) + subdivisions, spelled out or as a
 *     single-claimant code (gazetteer.ts). A country or a state/province pins the
 *     country as firmly as each other, and running them together is what makes
 *     "London, Ontario" — and "London, ON" — resolve to CA instead of
 *     coin-flipping on the city. Every country name in the pass is matched at
 *     every position; a name that could only be seen as a whole part would be
 *     invisible to the two-country check below, which is a wrong answer, not a
 *     conservative one (see LOCATION_COUNTRY_ALIASES).
 *   Pass 2 (CITIES) — only consulted when pass 1 found nothing, and CONSTRAINED
 *     by any multi-claimant subdivision code in the label (see below).
 *
 *   Within a pass, finding TWO different countries returns `null` (genuinely
 *   multi-country posting, e.g. "Paris, France • London, UK"). We do not pick a
 *   winner: 'unknown' is kept and shown, a wrong pick would be a wrong verdict.
 *
 * THE "City, ST" TRAP (gazetteer design rule 6)
 *   Dozens of US cities are named after European ones, so the city table alone
 *   reads "Melbourne, FL" as AU, "Paris, TX" as FR and "Naples, FL" as IT — a
 *   confident, in-scope, WRONG answer that offers a candidate a relocation which
 *   does not exist. The trailing code is what settles the label, so it is read:
 *     - single claimant  ("ON" → only Ontario)      → authoritative, pass 1.
 *     - several claimants ("CA" → California, Canada, Cagliari, Cádiz) → not a
 *       resolution, but a CONSTRAINT: the city pass may only return a country the
 *       code also claims. "Vancouver, CA" → CA (corroborated), "Venice, CA" →
 *       null (vetoed — Venice is IT, which "CA" cannot mean).
 *
 * MATCHING DISCIPLINE (inherited from vocab.ts)
 *   Exact lookups on a FOLDED key — never substring, so "Niger" can never match
 *   inside "Nigeria". Token windows try sub-phrases of a label, but each window
 *   is itself a whole-word key looked up exactly. Unmapped ⇒ null, never guessed.
 */
import { foldLabel, lookupFoldedCountry } from '../eligibility/vocab';
import {
  CITY_BY_LABEL,
  DESTINATION_COLLIDING_CODES,
  SUBDIVISION_BY_LABEL,
  SUBDIVISION_CODE_CLAIMANTS,
} from './gazetteer';

/**
 * Folded keys that vocab.ts maps to a COUNTRY but which, in a physical-location
 * label, far more often mean a subdivision of somewhere else. Skipped in the
 * authoritative pass so the city pass gets a chance.
 *
 * 'georgia' — vocab maps it to the country GE; in a jobs corpus "Atlanta,
 * Georgia" is overwhelmingly the US state. Skipping it lets "atlanta" → US
 * resolve, and a real Tbilisi posting still resolves via the city table.
 */
const AMBIGUOUS_COUNTRY_KEYS = new Set(['georgia']);

/**
 * Country aliases that are specific to LOCATION labels and deliberately NOT
 * added to vocab.ts (that dictionary drives candidate-eligibility verdicts, and
 * widening it would silently change existing verdicts — out of scope here).
 *
 * These are matched EXACTLY LIKE vocab's country names — whole label, whole
 * part, or token window — and that symmetry is load-bearing, not a convenience.
 * While they were whole-part-only, an alias-spelled country could never join the
 * two-country ambiguity check that the rest of the module is built around, so a
 * label naming one alias country and one vocab country silently resolved to the
 * vocab one: "US-NYC; …; Canada-Toronto" → CA, while the syntactically identical
 * "US / Canada" → null. Same posting, different answer, decided by which
 * dictionary happened to hold each name.
 *
 * What keeps the short ones ('us', 'gb') safe as free-floating words is the same
 * discipline every other table here relies on:
 *   - windows are WHOLE-WORD exact keys, so 'us' matches the standalone token
 *     "us" and never a fragment ("Belarus", "Austin");
 *   - longest-window-first means a phrase that contains the token resolves
 *     before the descent can reach it ("US San Francisco" settles on the city);
 *   - and a label that genuinely names a second country now yields two codes,
 *     which is `null` — the documented answer, not a coin flip.
 * Residual, accepted: a qualifier part like "US payroll" reads as the country.
 * It can only turn a resolution into `null` alongside another country, never
 * into a different confident country, which is the direction this module leans.
 *
 * Subdivision CODES stay whole-part-only — see `lookupAuthoritative`. They are
 * a different risk: 'or', 'in', 'me' and 'act' are ordinary English words.
 */
const LOCATION_COUNTRY_ALIASES: Record<string, string> = {
  us: 'US',
  'u s': 'US',
  'u s a': 'US',
  'the united states': 'US',
  'united states of america': 'US',
  gb: 'GB',
  'great britain': 'GB',
  deutschland: 'DE',
  espana: 'ES',
  italia: 'IT',
  belgique: 'BE',
  belgie: 'BE',
  osterreich: 'AT',
  nederland: 'NL',
  suisse: 'CH',
  schweiz: 'CH',
  brasil: 'BR',
};

/**
 * Separators boards actually use inside one location label: comma, slash,
 * semicolon, pipe, ampersand, bullet (ATS multi-office strings), middot,
 * parentheses, and a spaced hyphen/en-dash ("UK - London"). A bare hyphen is NOT
 * a separator — it belongs to real names ("Clermont-Ferrand", "In-Office").
 */
const SEPARATORS = /[,/;|&•·()[\]]|\s+[-–—]\s+/;

/** Defensive bounds so a pathological label can't drive quadratic work. */
const MAX_PARTS = 16;
const MAX_WORDS_PER_PART = 12;
const MAX_WINDOW = 3;

type Table = Record<string, string>;

/**
 * The folded lookup keys one string yields. Two, when the string contains a
 * hyphen: the plain fold and a hyphen-flattened variant. Both are needed because
 * the dictionaries are inconsistent about hyphens for good reason — vocab.ts has
 * "guinea-bissau" (the ISO spelling) while the gazetteer has "clermont ferrand"
 * (foldLabel leaves hyphens alone, so neither spelling can serve both).
 */
function keysFor(s: string): string[] {
  const folded = foldLabel(s);
  if (!folded) return [];
  const flattened = folded.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  return folded === flattened ? [folded] : [folded, flattened];
}

/** First hit across a string's folded variants. */
function lookupFirst(
  s: string,
  lookup: (key: string, whole: boolean) => string | null,
  whole: boolean,
): string | null {
  for (const key of keysFor(s)) {
    const code = lookup(key, whole);
    if (code) return code;
  }
  return null;
}

/**
 * Collect the distinct ISO-2 codes a label yields under one lookup strategy:
 * the whole label, then each separator-delimited part, then — only if the part
 * itself didn't match — contiguous word windows within that part.
 *
 * Windows are matched LONGEST-FIRST and stop at the first size that hits. That
 * greediness is load-bearing, not an optimization: scanning every size would let
 * a sub-word of an already-matched phrase contribute a second, bogus country —
 * "New York" matches `new york` → US at size 2, but descending to size 1 would
 * also match `york` → GB and make the label look ambiguous. Longest match wins,
 * exactly as it should.
 *
 * Short-circuits at two distinct countries: the caller only distinguishes
 * "exactly one" from "none or ambiguous", so a full scan buys nothing.
 */
function collect(
  label: string,
  lookup: (key: string, whole: boolean) => string | null,
): Set<string> {
  const found = new Set<string>();
  const add = (code: string | null): boolean => {
    if (code) found.add(code);
    return found.size > 1;
  };

  if (add(lookupFirst(label, lookup, true))) return found;

  for (const part of label.split(SEPARATORS).slice(0, MAX_PARTS)) {
    if (!part || !part.trim()) continue;
    if (add(lookupFirst(part, lookup, true))) return found;

    // The part as a whole didn't resolve — try word windows inside it, so
    // "Moorgate London" and "London Office" still find their city.
    const words = (keysFor(part).at(-1) ?? '').split(' ').slice(0, MAX_WORDS_PER_PART);
    if (words.length < 2) continue; // single word: already tried above
    for (let size = Math.min(MAX_WINDOW, words.length); size >= 1; size--) {
      let hit = false;
      for (let i = 0; i + size <= words.length; i++) {
        const code = lookup(words.slice(i, i + size).join(' '), false);
        if (code) {
          hit = true;
          if (add(code)) return found;
        }
      }
      if (hit) break; // longest match wins — never descend to shorter windows
    }
  }
  return found;
}

/**
 * Authoritative lookup: country names + location aliases + subdivisions, spelled
 * out or as a code with exactly ONE claimant.
 *
 * Country NAMES (vocab's table and the alias table alike) are matched at every
 * position; only CODES are `whole`-only, because 'or', 'in', 'me' and 'act' are
 * ordinary English words and letting them match inside a word window would turn
 * "Remote or Hybrid" into Oregon. As a whole comma-part they are unambiguously
 * the "City, ST" tail that boards actually write.
 */
function lookupAuthoritative(key: string, whole: boolean): string | null {
  const alias = LOCATION_COUNTRY_ALIASES[key];
  if (alias) return alias;
  if (!AMBIGUOUS_COUNTRY_KEYS.has(key)) {
    const country = lookupFoldedCountry(key);
    if (country) return country;
  }
  const named = (SUBDIVISION_BY_LABEL as Table)[key];
  if (named) return named;
  if (whole && !DESTINATION_COLLIDING_CODES.has(key)) {
    const claimants = SUBDIVISION_CODE_CLAIMANTS[key];
    if (claimants?.length === 1) return claimants[0] ?? null;
  }
  return null;
}

/**
 * Every country claimed by a subdivision code appearing as a whole part of the
 * label, or `null` when the label carries no code at all.
 *
 * Only ever consulted on the city pass, which by construction runs solely when
 * the authoritative pass found NOTHING — so any code reaching here already
 * failed the single-claimant test above and is genuinely ambiguous.
 *
 * The claimants of several codes are UNIONED, not intersected: a multi-office
 * label ("San Francisco, CA; Chicago, IL") names two subdivisions of the same
 * country, and intersecting unrelated code systems would veto it for no reason.
 * The union still vetoes the case this exists for — a city whose country NO code
 * in the label can mean.
 */
function codeClaimants(label: string): Set<string> | null {
  const claimed = new Set<string>();
  const addFrom = (s: string): void => {
    for (const key of keysFor(s)) {
      const claimants = SUBDIVISION_CODE_CLAIMANTS[key];
      if (claimants) {
        for (const code of claimants) claimed.add(code);
        return;
      }
    }
  };

  addFrom(label);
  for (const part of label.split(SEPARATORS).slice(0, MAX_PARTS)) {
    if (part.trim()) addFrom(part);
  }
  return claimed.size ? claimed : null;
}

/** City lookup — the fallback pass. */
function lookupCity(key: string): string | null {
  return (CITY_BY_LABEL as Table)[key] ?? null;
}

/**
 * Free-text location label → ISO 3166-1 alpha-2, or `null` when the label names
 * no recognizable place ("Hybrid", "Distributed") or names more than one country
 * (a genuinely multi-country posting).
 *
 * `null` is a first-class answer, not a failure — but it is not a free one, so
 * be precise about what it costs. Everywhere except the relocation route it
 * produces the 'unknown' verdict, which is kept and shown. On that route a
 * sponsored non-remote job with no country is 'ineligible' under the strict
 * default (SPONSOR_ALLOW_UNRESOLVED_COUNTRY=false, config.ts): a relocation
 * listing that will not say which country you would relocate TO cannot be
 * offered as one of the destination markets.
 *
 * Ambiguity is still biased toward `null` (gazetteer.ts design rule 4), because
 * the alternative is worse in kind, not just in degree: a WRONG country either
 * deletes a real in-scope job or — the failure this module exists to prevent —
 * advertises a relocation to a country the job does not sit in. A `null` is
 * recoverable by a gazetteer fix + recompute_audience_verdict; a confident lie
 * shown to a candidate is not.
 */
export function resolveJobCountry(label: string | null | undefined): string | null {
  if (!label) return null;
  const trimmed = label.trim();
  if (!trimmed) return null;

  const authoritative = collect(trimmed, lookupAuthoritative);
  if (authoritative.size === 1) return [...authoritative][0] ?? null;
  if (authoritative.size > 1) return null; // multi-country posting — don't pick

  const cities = collect(trimmed, lookupCity);
  if (cities.size !== 1) return null;
  const city = [...cities][0] ?? null;

  // A city name is the weakest evidence in this module, and an ambiguous
  // subdivision code in the same label outranks it: "Melbourne" is AU, but
  // "Melbourne, WA" cannot be — WA means Washington or Western Australia, never
  // Victoria. Contradiction ⇒ null, exactly as a two-country label already does.
  const claimed = codeClaimants(trimmed);
  if (city && claimed && !claimed.has(city)) return null;
  return city;
}

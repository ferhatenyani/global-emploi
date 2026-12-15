import type { ContractType, Eligibility, JobLocation, RemoteType } from '../../types';
import { UNKNOWN_ELIGIBILITY } from '../../eligibility';
import { resolveJobCountry } from '../../location';

import type { AtsEligibilityHint } from './types';

/**
 * Build candidate `eligibility` for an ATS posting from the company's curated
 * hint and the posting's remoteness. ATS feeds carry no eligibility field, so
 * curation is the only signal (ARCHITECTURE: ATS eligibility comes from curation).
 *
 *  - No hint                         → 'unknown' (neutral; kept, never dropped).
 *  - Remote role                     → visa 'not_required'; open-ness only from
 *                                      curation (globalRemote / regions / countries),
 *                                      else 'unknown' (we don't claim worldwide).
 *                                      A label that says remote AND names a country
 *                                      ("Remote - US") is a RESIDENCY restriction and
 *                                      lands in `countries` — see remoteLabelCountry.
 *  - On-site/hybrid at a visaSponsor → visa 'sponsored' (⇒ eligible via the
 *                                      relocation route; we do NOT claim worldwide).
 *  - On-site/hybrid, no sponsorship  → 'unknown'.
 */
export function buildAtsEligibility(
  hint: AtsEligibilityHint | undefined,
  isRemote: RemoteType | null,
  locationLabel: string | null = null,
): Eligibility {
  // A remote posting whose own label names a country is stating WHO may take it
  // ("Remote - US" = you must reside in the US), not merely where the office is.
  // That distinction is the whole reason §4e refuses to judge remote rows by
  // location.country: an address is not a restriction, but this IS one, so it
  // belongs on the candidate axis where the ordinary geo-lock rule handles it.
  //
  // Guarded by isRemoteLabel so it only fires on labels that actually say remote.
  // A plain "New York, NY" on a role marked remote by workplaceType is an office
  // address and is deliberately NOT read as a restriction — resolving that would
  // re-create exactly the category error §4d fixed. Measured 2026-08-19: 480 of
  // the 671 leaked remote US rows carry a remote-AND-country label; the ~100 with
  // a bare-address label stay 'unknown' on purpose.
  // Both halves are required: the ROLE must be remote (otherwise the candidate has
  // to be there and §4d/§4e own the decision, on location.country) AND the LABEL
  // must itself say remote (otherwise it is an address, not a restriction).
  const labelCountry =
    isRemote === 'remote' && isRemoteLabel(locationLabel)
      ? resolveJobCountry(locationLabel)
      : null;

  if (!hint) {
    if (!labelCountry) return UNKNOWN_ELIGIBILITY;
    // No curated hint, but the posting restricts residency itself. That is a real
    // fact about the listing and is worth storing even with nothing curated.
    return {
      worldwide: false,
      regions: [],
      countries: [labelCountry],
      timezones: null,
      visa: 'not_required',
      raw: `ats-label:remote-in ${labelCountry}`,
    };
  }
  const regions = hint.regions ?? [];
  // EligibilitySchema validates countries as /^[A-Z]{2}$/, so a lowercase curated
  // entry ('fr') would fail zod and drop EVERY remote job of that company. Upper-case
  // the hint. (regions are already RegionToken-typed, so they need no coercion.)
  const countries = (hint.countries ?? []).map((c) => c.toUpperCase());

  if (isRemote === 'remote') {
    // The posting's own residency restriction OVERRIDES the curated assertion: a
    // company-level "we hire remotely across EMEA" is a general claim, while
    // "Remote - US" on this req is specific to it, and the specific one is the
    // truth about THIS job. So a label country suppresses worldwide and replaces
    // the curated openness rather than being unioned into it (a union would leave
    // EMEA in place and keep serving a US-only req to the audience).
    if (labelCountry) {
      return {
        worldwide: false,
        regions: [],
        countries: [labelCountry],
        timezones: null,
        visa: 'not_required',
        raw: `${atsRaw('remote', hint)} + label:remote-in ${labelCountry}`,
      };
    }
    const worldwide = hint.globalRemote === true;
    if (!worldwide && regions.length === 0 && countries.length === 0) return UNKNOWN_ELIGIBILITY;
    return {
      worldwide,
      regions,
      countries,
      timezones: null,
      visa: 'not_required',
      raw: atsRaw('remote', hint),
    };
  }

  // On-site / hybrid / unknown arrangement: eligible only if the employer sponsors.
  // visa:'sponsored' is the eligibility signal — the relocation route, where the
  // CANDIDATE's location is moot but the JOB's country is bounded to the served
  // destination markets (§4d). We keep worldwide FALSE so the stored location
  // facts stay honest: "sponsored", not "open to anyone anywhere".
  if (hint.visaSponsor === true) {
    return {
      worldwide: false,
      regions,
      countries,
      timezones: null,
      visa: 'sponsored',
      raw: atsRaw('visaSponsor', hint),
    };
  }
  return UNKNOWN_ELIGIBILITY;
}

/**
 * Record WHICH curated assertion drove this verdict, for audit (the prior code
 * stored a bare constant, losing the trail). Folds the hint's specifics into the
 * `raw` string so a stored row is self-describing without re-reading companies.ts.
 */
function atsRaw(kind: 'remote' | 'visaSponsor', hint: AtsEligibilityHint): string {
  const detail = [
    hint.globalRemote ? 'globalRemote' : null,
    hint.regions?.length ? `regions=${hint.regions.join('|')}` : null,
    hint.countries?.length ? `countries=${hint.countries.join('|')}` : null,
  ]
    .filter(Boolean)
    .join(',');
  return detail ? `ats-curated:${kind} (${detail})` : `ats-curated:${kind}`;
}

/** Turn a board slug into a readable fallback name ("acme-corp" → "Acme Corp"). */
export function deslug(slug: string): string {
  return slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Map a provider "workplace type" string onto the canonical remote enum. */
export function mapWorkplace(workplaceType?: string): RemoteType | null {
  if (!workplaceType) return null;
  const t = workplaceType.toLowerCase().replace(/[\s_-]/g, '');
  if (t === 'remote') return 'remote';
  if (t === 'hybrid') return 'hybrid';
  if (t === 'onsite') return 'on_site';
  return null;
}

/** Map a free-text employment/commitment label onto the canonical contract enum. */
export function mapEmployment(label?: string): ContractType | null {
  if (!label) return null;
  const t = label.toLowerCase();
  if (/full[\s-]?time/.test(t)) return 'full_time';
  if (/part[\s-]?time/.test(t)) return 'part_time';
  if (/intern(ship)?/.test(t)) return 'internship';
  if (/contract|freelance/.test(t)) return 'contract';
  if (/temporary|temp\b|fixed[\s-]?term/.test(t)) return 'temporary';
  return 'other';
}

/** True when a location label denotes remote rather than a real place. */
export function isRemoteLabel(loc?: string | null): boolean {
  return !!loc && /\bremote\b|\banywhere\b|worldwide/i.test(loc);
}

/**
 * Physical location facts for an ATS posting, from the single free-text label
 * every provider gives us ("Paris, France", "Toronto", "Hybrid", "Remote - Canada").
 * Shared by greenhouse/lever/ashby so the three stay identical.
 *
 * `country` is resolved even when the label ALSO reads as remote: "Remote -
 * Canada" names a real country, and dropping it because the string contains
 * "remote" would throw away a fact. `city`, by contrast, stays null for those —
 * "Remote" is not a city. The two fields answer different questions.
 *
 * Populating `country` is what makes the visa-sponsored destination gate work
 * (evaluate.ts, ARCHITECTURE.md §4d); it is also what lets the SQL mirror
 * recompute those verdicts in-place, since `recompute_audience_verdict` reads
 * `jobs.country` and can only be as good as what we store here.
 */
export function atsLocation(locName: string | null): JobLocation {
  return {
    city: locName && !isRemoteLabel(locName) ? locName : null,
    region: null,
    country: resolveJobCountry(locName),
    lat: null,
    lng: null,
  };
}

export function isoFromMs(ms?: number): string | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  return new Date(ms).toISOString();
}

export function isoFromString(value?: string): string | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * Shared eligibility builder for the remote-only boards (Remotive, RemoteOK,
 * Himalayas, Jobicy). Each of those sources states a candidate-location
 * restriction in its own field shape but with the same meaning, so normalizers
 * just collect the raw label(s) (+ timezone offsets where the source gives them)
 * and hand them here. This keeps the per-normalizer change to a single call and
 * the mapping logic in one tested place (vocab.ts).
 */
import type { Eligibility } from '../types';
import { classifyLabels } from './vocab';
import { resolveJobCountry } from '../location';

/**
 * Build `eligibility` for a fully-remote listing from its raw restriction
 * labels and optional allowed timezone offsets.
 *
 * - `visa` is always `not_required`: these jobs are remote, so taking one needs
 *   no work visa regardless of where the candidate lives.
 * - A listing with NO restriction signal at all (no labels, no timezones) is
 *   treated as `worldwide` — an unrestricted remote post is open to anyone.
 * - `raw` preserves the original label(s) for audit and future re-mapping.
 */
export function buildRemoteBoardEligibility(
  rawLabels: ReadonlyArray<string | null | undefined>,
  timezones?: ReadonlyArray<number> | null,
): Eligibility {
  const labels = rawLabels.map((s) => (s ?? '').trim()).filter(Boolean);
  const tzClean = (timezones ?? [])
    .filter((n) => typeof n === 'number' && Number.isFinite(n))
    .map((n) => Math.round(n));
  const tz = tzClean.length ? tzClean : null;

  const classified = classifyLabels(labels);
  const hasSignal = labels.length > 0 || tz != null;

  // ---- Gazetteer fallback (§4e) -------------------------------------------
  // classifyLabels only knows COUNTRY and REGION names; anything else it drops,
  // "never guessed". That is right for its job, but it means a board stating the
  // restriction as a CITY — "Boston", "Redwood City", "San Francisco," — produced
  // no facts at all, so the row scored 'unknown' and was served to an audience
  // that plainly cannot take it. (10 live rows on 2026-08-19, all remoteok.)
  //
  // The city→ISO-2 answer already exists: src/location/'s curated gazetteer, the
  // same one the §4d gate resolves ATS labels with. So consult it as a SECOND
  // pass, and only when the dictionary found NOTHING — a label vocab could read
  // is already authoritative and must not be second-guessed here.
  //
  // Per LABEL, not per comma-part: resolveJobCountry does its own splitting and
  // answers null on a genuinely multi-country label ("US / Canada"), which is the
  // conservative direction. This can promote as well as narrow — "Casablanca" →
  // MA is an audience country and correctly reads as open — because it is
  // recovering the label's real meaning, not applying a policy.
  const countries = [...classified.countries];
  if (!classified.worldwide && classified.regions.length === 0 && countries.length === 0) {
    for (const label of labels) {
      const resolved = resolveJobCountry(label);
      if (resolved && !countries.includes(resolved)) countries.push(resolved);
    }
  }

  return {
    worldwide: classified.worldwide || !hasSignal,
    regions: classified.regions,
    countries,
    timezones: tz,
    visa: 'not_required',
    raw: labels.length ? labels.join(' | ') : null,
  };
}

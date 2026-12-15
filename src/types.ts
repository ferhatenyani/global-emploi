/**
 * Canonical job schema — the single shape every source is normalized into.
 *
 * This file is deliberately dependency-light (only zod) so it can be imported
 * verbatim by the future Next.js/Supabase app for shared typing between the
 * pipeline and the frontend.
 */
import { z } from 'zod';

/**
 * Canonical contract types. Each source has its own vocabulary
 * (Job Bank: Employment Type + Employment Term; the remote boards each ship
 * their own free-text labels). Normalizers map onto this small enum and always
 * preserve the original value inside `raw_json`.
 */
export const CONTRACT_TYPES = [
  'full_time',
  'part_time',
  'contract',
  'internship',
  'temporary',
  'other',
] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

/** Period that salary_min/salary_max are expressed in. Without this, salary
 *  figures from different sources are not comparable (e.g. 30/hour vs 60k/year). */
export const SALARY_PERIODS = ['hour', 'day', 'week', 'month', 'year'] as const;
export type SalaryPeriod = (typeof SALARY_PERIODS)[number];

/** Work arrangement. Best-effort: null when the source gives no clear signal. */
export const REMOTE_TYPES = ['remote', 'hybrid', 'on_site'] as const;
export type RemoteType = (typeof REMOTE_TYPES)[number];

/**
 * Visa posture for taking the job from outside the employer's country.
 *  - not_required:    remote role; no work visa needed (every remote board).
 *  - sponsored:       employer sponsors relocation/visa.
 *  - required_unknown: a visa is needed and we don't know if it's sponsored.
 */
export const VISA_STATUSES = ['not_required', 'sponsored', 'required_unknown'] as const;
export type VisaStatus = (typeof VISA_STATUSES)[number];

/**
 * Supra-region tokens — the controlled vocabulary for `eligibility.regions`.
 * Defined HERE (in the dependency-light canonical schema) so EligibilitySchema
 * can validate against it directly and a normalizer typo can't slip a bogus
 * token through. src/eligibility/vocab.ts imports + re-exports these and owns the
 * label→token dictionary that PRODUCES them. Keep in sync with the SQL mirror in
 * supabase/migrations/0009 and the audience config in src/config.ts.
 */
export const REGION_TOKENS = [
  'WORLDWIDE',
  'AFRICA',
  'MENA',
  'EMEA',
  'EUROPE',
  'EU',
  'NORTH_AMERICA',
  'AMERICAS',
  'LATAM',
  'APAC',
  'ASIA',
  'MIDDLE_EAST',
] as const;
export type RegionToken = (typeof REGION_TOKENS)[number];
export const RegionTokenSchema = z.enum(REGION_TOKENS);

/**
 * Candidate ELIGIBILITY — *who may take this job*, kept strictly separate from
 * the job's physical `location` (where the work nominally sits). Sources state
 * candidate restrictions ("USA only", "EMEA", "Worldwide") that used to get
 * flattened into location.region/country, losing their meaning; this captures
 * them as audience-independent facts. The decision rule (evaluateEligibility)
 * and the configured audience turn these into a per-board verdict.
 *
 * All fields are facts about the LISTING, never about a particular audience — so
 * a stored job never needs re-ingesting when the served audience changes.
 */
export const EligibilitySchema = z.object({
  /** Open to candidates anywhere. */
  worldwide: z.boolean(),
  /** Controlled-vocab supra-region tokens (REGION_TOKENS). The enum is enforced
   *  so a non-conforming token is dropped at validation (runSource.ts), never
   *  silently mis-judged into a false verdict. */
  regions: z.array(RegionTokenSchema),
  /** ISO 3166-1 alpha-2 candidate-allowed countries (uppercase two-letter). */
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)),
  /** Allowed UTC offsets if the source gives them (e.g. [1, 2]); null if not. */
  timezones: z.array(z.number()).nullable(),
  /** Visa posture; null when the source gives no signal. */
  visa: z.enum(VISA_STATUSES).nullable(),
  /** Original source label(s), for audit + future re-mapping. */
  raw: z.string().nullable(),
});
export type Eligibility = z.infer<typeof EligibilitySchema>;

/** Stable identifier for each source. Used in fingerprints and store partitioning. */
export const SOURCE_NAMES = [
  'job_bank',
  'jobicy',
  'himalayas',
  'arbeitnow',
  'remotive',
  'remoteok',
  'ats',
] as const;
export type SourceName = (typeof SOURCE_NAMES)[number];

export const JobLocationSchema = z.object({
  city: z.string().nullable(),
  /** Admin area below country: province (CA), région/département (FR), state/region elsewhere. */
  region: z.string().nullable(),
  /**
   * ISO 3166-1 alpha-2 (e.g. "FR", "CA", "GB", "DE"), or null when the label
   * could not be resolved to one country (src/location/resolveJobCountry).
   *
   * The shape is PINNED, like EligibilitySchema.countries above, because this
   * field is a DECISION INPUT: the visa-sponsored destination gate reads it
   * (evaluate.ts, ARCHITECTURE.md §4d). A dirty value here — "usa", " FR",
   * "France" — does not fail loudly, it silently produces a false 'ineligible'
   * for a relocation listing. Dropping the job at validation is the cheaper
   * error: the pipeline re-ingests every run, a wrong verdict does not heal.
   * Mirrored at the other end by the jobs_country_iso2_chk CHECK (migration
   * 0038), which covers the writers that never pass through this schema.
   */
  country: z
    .string()
    .regex(/^[A-Z]{2}$/, 'country must be an uppercase ISO 3166-1 alpha-2 code')
    .nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
});
export type JobLocation = z.infer<typeof JobLocationSchema>;

export const CanonicalJobSchema = z.object({
  title: z.string().min(1).max(1000),
  company: z.string().max(500).nullable(),
  location: JobLocationSchema,
  contract_type: z.enum(CONTRACT_TYPES).nullable(),
  /** Work arrangement (best-effort; null when unknown). */
  is_remote: z.enum(REMOTE_TYPES).nullable(),
  /**
   * Candidate eligibility — who may take this job (audience-independent facts).
   * Owned by the normalizer; distinct from physical `location` above. See
   * EligibilitySchema and src/eligibility/.
   */
  eligibility: EligibilitySchema,
  salary_min: z.number().nullable(),
  salary_max: z.number().nullable(),
  /** ISO 4217 (e.g. "EUR", "CAD", "GBP"). */
  salary_currency: z.string().nullable(),
  /** Period salary_min/max apply to (hour/month/year…). */
  salary_period: z.enum(SALARY_PERIODS).nullable(),
  /** Source's own job-field/occupation label (NOT a unified taxonomy yet). */
  category: z.string().max(500).nullable(),
  /** ISO 639-1 language of the listing (e.g. "fr", "en"). */
  language: z.string().max(20).nullable(),
  /** ISO 8601 UTC string, e.g. "2026-05-09T00:00:00.000Z". */
  posted_date: z.string().max(64).nullable(),
  source_name: z.enum(SOURCE_NAMES),
  source_external_id: z.string().min(1).max(1000),
  /**
   * Apply/source link. Coerced to null unless it is an http(s) URL — the UI
   * renders this straight into <a href>/window.open and React does NOT sanitize
   * href, so a `javascript:`/`data:` scheme from a third-party source would be
   * DOM-XSS. Defense-in-depth behind the UI's safeExternalUrl() gate; a bad
   * scheme drops only the link, never the whole job. Mirrors email.ts safeUrl().
   */
  source_url: z
    .string()
    .max(4000)
    .nullable()
    .transform((u) => (u && /^https?:\/\//i.test(u.trim()) ? u : null)),
  /** Plain text (HTML stripped). Original/raw text is preserved in raw_json. */
  description: z.string().max(200_000).nullable(),
  /** The untouched source payload — nothing is ever lost during normalization. */
  raw_json: z.unknown(),
  /**
   * Stable, unique fingerprint derived from (source_name + source_external_id).
   * This is the upsert key. See util/fingerprint.ts.
   */
  fingerprint: z.string().min(1),
});
export type CanonicalJob = z.infer<typeof CanonicalJobSchema>;

/**
 * What the store persists. The lifecycle fields below are added by the store
 * layer, not by fetchers — they support `markMissingAndExpire`, which expires
 * jobs that disappear from a source between runs.
 */
export interface StoredJob extends CanonicalJob {
  /** ISO 8601 UTC — first time this fingerprint was ever upserted. */
  first_seen_at: string;
  /** ISO 8601 UTC — most recent run that saw this job. */
  last_seen_at: string;
  status: 'active' | 'expired';
  /** ISO 8601 UTC — when it was marked expired, else null. */
  expired_at: string | null;
}

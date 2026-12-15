import type { RegionToken } from '../../types';

/** Supported ATS providers (each has a public, no-auth job-board JSON endpoint). */
export type AtsProvider = 'greenhouse' | 'lever' | 'ashby';

/**
 * Curated eligibility for one company. ATS feeds never STATE candidate
 * eligibility (no visa/region field), so for this source it comes from curation:
 * we assert, per known employer, what we know about who may take their jobs. The
 * normalizer turns these facts + the job's remoteness into `eligibility`
 * (see ats/shared.ts buildAtsEligibility).
 */
export interface AtsEligibilityHint {
  /**
   * Employer is a known visa sponsor / relocates foreign hires. Applies to
   * NON-remote roles (on-site/hybrid/unknown) → visa:'sponsored', worldwide.
   * This is a company-level assertion, not a per-posting guarantee — see the
   * decision doc. Remote roles never need a visa, so this flag doesn't touch them.
   */
  visaSponsor?: boolean;
  /** Company hires WORLDWIDE for its remote roles (remote jobs → worldwide). Use
   *  sparingly — many "remote" roles are region-locked despite the company. */
  globalRemote?: boolean;
  /** Known candidate-allowed supra-region tokens for remote roles (e.g. ['EMEA']).
   *  Typed to REGION_TOKENS so a curated typo is a compile error, not a silently
   *  dropped row at validation (mirrors the EligibilitySchema.regions enum). */
  regions?: RegionToken[];
  /** Known candidate-allowed ISO 3166-1 alpha-2 countries for remote roles. */
  countries?: string[];
}

/** One company to pull from. `slug` is the board token in the provider's URL. */
export interface AtsCompany {
  provider: AtsProvider;
  /** Board token, e.g. Greenhouse "stripe", Lever "leverdemo", Ashby "Ashby". */
  slug: string;
  /** Optional display name (some providers don't return it in the payload). */
  name?: string;
  /** Curated candidate-eligibility facts for this employer (optional). */
  eligibility?: AtsEligibilityHint;
}

// --- Greenhouse: GET boards-api.greenhouse.io/v1/boards/{slug}/jobs?content=true
export interface GreenhouseJob {
  id: number;
  title?: string;
  content?: string; // HTML, DOUBLE entity-encoded (&lt;h2&gt;…)
  absolute_url?: string;
  updated_at?: string;
  first_published?: string;
  company_name?: string;
  language?: string;
  location?: { name?: string };
  departments?: Array<{ name?: string }>;
  [key: string]: unknown;
}
export interface GreenhouseResponse {
  jobs?: GreenhouseJob[];
  meta?: { total?: number };
}

// --- Lever: GET api.lever.co/v0/postings/{slug}?mode=json  (returns an array)
export interface LeverJob {
  id: string;
  text?: string; // title
  descriptionPlain?: string;
  description?: string; // HTML
  hostedUrl?: string;
  applyUrl?: string;
  createdAt?: number; // ms epoch
  workplaceType?: string; // remote | on-site | hybrid
  categories?: {
    commitment?: string; // e.g. "Regular Full Time (Salary)"
    department?: string;
    location?: string;
    team?: string;
  };
  salaryRange?: { min?: number; max?: number; currency?: string; interval?: string } | null;
  [key: string]: unknown;
}

// --- Ashby: GET api.ashbyhq.com/posting-api/job-board/{slug}?includeCompensation=true
export interface AshbyJob {
  id: string;
  title?: string;
  descriptionPlain?: string;
  descriptionHtml?: string;
  jobUrl?: string;
  applyUrl?: string;
  location?: string;
  department?: string;
  team?: string;
  employmentType?: string; // FullTime | PartTime | Intern | Contract | Temporary
  isRemote?: boolean;
  workplaceType?: string;
  publishedAt?: string; // ISO
  compensation?: { compensationTierSummary?: string } | null;
  [key: string]: unknown;
}
export interface AshbyResponse {
  jobs?: AshbyJob[];
  apiVersion?: string;
}

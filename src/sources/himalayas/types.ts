/** Subset of the Himalayas /jobs/api response we rely on. */
export interface HimalayasJob {
  guid: string; // canonical URL — unique per listing
  title?: string;
  // NOTE: at limit=20 exactly the API stubs companyName -> "name" and
  // companyLogo -> "thumbnail_url". companySlug stays real, so we cap limit at
  // 19 (see client) and fall back to the slug defensively in normalize.
  companyName?: string;
  companySlug?: string;
  companyLogo?: string;
  excerpt?: string;
  description?: string; // HTML
  pubDate?: number; // Unix seconds
  expiryDate?: number; // Unix seconds
  applicationLink?: string;
  locationRestrictions?: string[]; // e.g. ["Canada"], ["Worldwide"]
  timezoneRestrictions?: number[];
  seniority?: string[]; // e.g. ["Senior"]
  categories?: string[]; // e.g. ["Machine-Learning-Engineering"]
  minSalary?: number;
  maxSalary?: number;
  salaryPeriod?: string; // e.g. "annual"
  currency?: string; // ISO 4217, e.g. "CAD"
  employmentType?: string; // e.g. "Full Time"
  [key: string]: unknown;
}

export interface HimalayasResponse {
  totalCount?: number;
  offset?: number;
  limit?: number;
  jobs?: HimalayasJob[];
}

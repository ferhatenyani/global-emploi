/** Subset of the Jobicy /api/v2/remote-jobs response we rely on. */
export interface JobicyJob {
  id: number;
  url?: string;
  jobSlug?: string;
  jobTitle?: string;
  companyName?: string;
  companyLogo?: string;
  jobIndustry?: string[]; // e.g. ["Software Engineering"]
  jobType?: string[]; // e.g. ["Full-Time"]
  jobGeo?: string; // e.g. "USA", "Europe", "Anywhere"
  jobLevel?: string; // e.g. "Senior"
  jobExcerpt?: string;
  jobDescription?: string; // HTML
  pubDate?: string; // ISO 8601
  // Salary fields are only present when the listing provides them.
  annualSalaryMin?: number | string;
  annualSalaryMax?: number | string;
  salaryCurrency?: string; // ISO 4217, e.g. "USD"
  [key: string]: unknown;
}

export interface JobicyResponse {
  jobCount?: number;
  jobs?: JobicyJob[];
  success?: boolean;
}

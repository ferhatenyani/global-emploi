/** Subset of the Arbeitnow /api/job-board-api response we rely on. */
export interface ArbeitnowJob {
  slug: string; // unique per listing
  company_name?: string;
  title?: string;
  description?: string; // HTML
  remote?: boolean;
  url?: string;
  tags?: string[]; // e.g. ["Finance", "bachelor's degree"]
  job_types?: string[]; // e.g. ["Full-time permanent", "experienced"]
  location?: string; // e.g. "Magdeburg"
  created_at?: number; // Unix seconds
  [key: string]: unknown;
}

export interface ArbeitnowResponse {
  data?: ArbeitnowJob[];
  links?: { next?: string | null };
  meta?: { current_page?: number; last_page?: number };
}

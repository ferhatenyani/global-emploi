/** Subset of the Remotive /api/remote-jobs response we rely on. */
export interface RemotiveJob {
  id: number;
  url?: string;
  title?: string;
  company_name?: string;
  company_logo?: string;
  category?: string;
  tags?: string[];
  job_type?: string; // e.g. "full_time", "contract"
  publication_date?: string; // ISO, NO timezone designator (treat as UTC)
  candidate_required_location?: string; // e.g. "Brazil", "Worldwide", "USA"
  salary?: string; // free text, e.g. "$80k - $100k" (often empty)
  description?: string; // HTML
  [key: string]: unknown;
}

export interface RemotiveResponse {
  'job-count'?: number;
  'total-job-count'?: number;
  jobs?: RemotiveJob[];
}

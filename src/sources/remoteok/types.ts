/**
 * RemoteOK returns a flat JSON array. The FIRST element is a legal/attribution
 * object (no id/position), not a job — the client filters it out. Real entries
 * look like RemoteOKJob below.
 */
export interface RemoteOKJob {
  id: string | number;
  slug?: string;
  epoch?: number; // Unix seconds
  date?: string; // ISO 8601 with timezone
  company?: string;
  company_logo?: string;
  position?: string; // job title
  tags?: string[];
  description?: string; // HTML
  location?: string; // free text, e.g. "Worldwide", "London, …, United Kingdom"
  apply_url?: string;
  url?: string;
  salary_min?: number; // 0 when absent
  salary_max?: number; // 0 when absent
  [key: string]: unknown;
}

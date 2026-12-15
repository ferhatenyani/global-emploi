/**
 * One `<entry>` from Job Bank's Atom feed, already unescaped and split out of
 * the `<summary>` HTML blob. Everything is a plain string (or null when the feed
 * omitted it) — interpretation happens in normalize.ts, not here.
 */
export interface JobBankFeedEntry {
  /** Job Bank's human-facing "Job number" (e.g. "3620572"). Our external id. */
  jobNumber: string;
  /** Posting title, as published. */
  title: string | null;
  /** Canonical public posting URL (the `<link rel="alternate">` href). */
  url: string | null;
  /** `<updated>` — ISO-8601 UTC, the feed's own freshness stamp. */
  updated: string | null;
  /** "Bedford (NS)" — city + province, as one label. */
  locationLabel: string | null;
  /** Employer name. Job Bank's open-data CSV has no such column; the feed does. */
  employer: string | null;
  /** "$18.00 to $25.00 hourly (to be negotiated)" — free text. */
  salaryLabel: string | null;
}

/**
 * Shapes exchanged between the matcher RPC, the digest renderer, and the Resend
 * sender. Kept separate so the email/rendering code has no knowledge of HTTP or
 * Supabase.
 */

/** One (user, job) match row, exactly as match_new_jobs() returns it. */
export interface MatchRow {
  user_id: string;
  email: string;
  /**
   * Recipient's display name, for the greeting. Optional: match_new_jobs only
   * returns it once migration 0015 is applied, so the renderer must treat it as
   * possibly-absent and fall back to a name-less greeting.
   */
  full_name?: string | null;
  job_fingerprint: string;
  title: string;
  company: string | null;
  city: string | null;
  country: string | null;
  is_remote: string | null;
  source_name: string;
  source_url: string | null;
  posted_date: string | null;
  first_seen_at: string;
}

/** All of one user's matches for this run — what becomes a single digest email. */
export interface UserDigest {
  userId: string;
  email: string;
  /** First name (or full name) for the greeting; null when unknown. */
  fullName: string | null;
  jobs: MatchRow[];
}

/** Outcome of one digest send, used both for logging and the run summary. */
export interface SendResult {
  digest: UserDigest;
  status: 'sent' | 'failed';
  error: string | null;
}

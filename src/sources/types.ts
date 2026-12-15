import type { CanonicalJob, SourceName } from '../types';

/** Result of running a single source's fetch+normalize. */
export interface SourceFetchResult {
  jobs: CanonicalJob[];
  /**
   * Every external id observed in this run. Passed to
   * store.markMissingAndExpire so listings that vanished get expired.
   * NOTE: for paginated/capped runs this is only the ids actually fetched —
   * expiry is therefore scoped to what we pulled (see each fetcher's notes).
   */
  seenExternalIds: string[];
  /**
   * Did this run observe the source's COMPLETE active set? Absent ⇒ complete
   * (the safe default for sources that always fetch everything). A complete-set
   * source can set it to `false` for a single run when it detects the response
   * was truncated (capped/paginated-out), so the pipeline skips per-run expiry
   * for that run rather than expiring the live jobs it never saw.
   */
  completeSet?: boolean;
}

/** Whether a source has the credentials/config it needs to run. */
export interface ConfigCheck {
  ok: boolean;
  /** Human-readable names of missing requirements (e.g. env vars). */
  missing: string[];
}

/**
 * Uniform contract every source implements. The pipeline only knows about this
 * interface, so adding a 4th source later is just a new file + registry entry.
 */
export interface SourceFetcher {
  readonly name: SourceName;
  /**
   * Does one run() observe this source's ENTIRE active inventory?
   *
   * - true  → the run sees everything the source currently lists, so the per-run
   *   "not seen = expired" path (markMissingAndExpire) is correct and tight.
   * - false → the run only pulls a capped/freshest WINDOW of a larger board
   *   (e.g. Himalayas' 3.8k of ~91k). Instant expiry would wrongly expire every
   *   live job outside the window, so the pipeline skips it and relies solely on
   *   the staleness sweep (expireStale) instead.
   *
   * Omitted is treated as `true` (the safe default for small, fully-fetched
   * boards). Set it to `false` on any source that pages a slice of a big board.
   */
  readonly fetchesCompleteSet?: boolean;
  /** Cheap, side-effect-free check of required configuration. */
  checkConfig(): ConfigCheck;
  /** Fetch raw data, normalize to CanonicalJob[]. Must not write to the store. */
  run(): Promise<SourceFetchResult>;
}

import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

// Local narrowed alias — the default SupabaseClient generic parameters vary
// across minor versions of @supabase/supabase-js, and hard-coding them in the
// helper signatures causes the type of `createSupabaseClient(...)` to fail
// assignment. `any` here is scoped to the two internal helpers only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = SupabaseClient<any, any, any, any, any>;

/*
 * statsRepo — public landing-page counters.
 *
 * Different from the other real repos in three ways, all deliberate:
 *
 *  1. Uses `@supabase/supabase-js` directly (not `@supabase/ssr`), because the
 *     landing page is public: no cookies, no session stitching, no auth.
 *     A single anon-key client is the simplest thing that reads through RLS.
 *
 *  2. Wrapped in BOTH `React.cache` (per-request dedupe if multiple islands
 *     ever call it) AND Next's `unstable_cache` with a 5-minute TTL (across
 *     requests). The landing itself is already `revalidate = 1800` (30 min),
 *     but caching the query at the repo level keeps the ISR revalidation
 *     itself cheap when it fires.
 *
 *  3. Never throws. Every count is best-effort — if the query fails (network,
 *     RLS misconfig, missing env at build), the field returns null and the UI
 *     renders an em-dash. A public landing page must not 500 because the DB
 *     is unreachable.
 *
 * RLS note: anon SELECT is limited to rows where status='active' (migration
 * 0001, policy at line 265). So `.eq('status', 'active')` is redundant in
 * theory — we keep it explicit anyway for readability and to survive a future
 * policy tweak that widens the anon view.
 */

export interface LandingStats {
  /** count(*) of jobs where status='active'. Anchor number for the bento. */
  activeJobsCount: number | null;
  /** distinct source_name across active jobs — how many boards feed the index. */
  activeSourcesCount: number | null;
}

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/**
 * Log server-side without leaking to the client bundle. Prefixed so it's
 * greppable in Vercel logs during an outage.
 */
function logStatsError(step: string, err: unknown) {
  // eslint-disable-next-line no-console
  console.warn(`[statsRepo] ${step} failed:`, err instanceof Error ? err.message : err);
}

async function fetchActiveJobsCount(supabase: AnySupabase): Promise<number | null> {
  try {
    // head:true means: no rows in the response body, only the exact count in
    // the Content-Range header. Cheapest way to get count(*) via PostgREST.
    const { count, error } = await supabase
      .from('jobs')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active');
    if (error) throw error;
    return count ?? 0;
  } catch (err) {
    logStatsError('activeJobsCount', err);
    return null;
  }
}

async function fetchActiveSourcesCount(supabase: AnySupabase): Promise<number | null> {
  try {
    // PostgREST has no DISTINCT COUNT primitive over anon-readable rows, and
    // we don't want to add a SECURITY DEFINER RPC just for a landing number.
    // The active source cardinality is small (< 10 in practice — see
    // ACTIVE_SOURCE_NAMES in src/sources/index.ts, capped at 6-8), so we pull
    // one page of source_name values and count uniques in memory. Cheap.
    //
    // Cap the page at 500 — comfortably above realistic cardinality even if
    // hundreds of sources ever came online, and small enough that the
    // response is a few KB.
    const { data, error } = await supabase
      .from('jobs')
      .select('source_name')
      .eq('status', 'active')
      .limit(500);
    if (error) throw error;
    if (!data) return 0;
    const uniq = new Set<string>();
    for (const row of data as Array<{ source_name: string | null }>) {
      if (row.source_name) uniq.add(row.source_name);
    }
    return uniq.size;
  } catch (err) {
    logStatsError('activeSourcesCount', err);
    return null;
  }
}

/**
 * Underlying query — not exported. Wrapped by `unstable_cache` + `React.cache`
 * below. Runs the two counters in parallel so p95 = max(individual latencies),
 * not sum. `Promise.all` is safe here because both branches catch internally
 * and return `null` on failure.
 */
async function loadLandingStats(): Promise<LandingStats> {
  // Env missing at build time (e.g. preview without secrets): return nulls so
  // the UI degrades gracefully rather than crashing during static analysis.
  if (!SUPABASE_URL || !SUPABASE_ANON) {
    logStatsError('config', 'NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY is unset');
    return { activeJobsCount: null, activeSourcesCount: null };
  }

  try {
    // No cookies, no auth — this is a public read. `persistSession: false`
    // keeps the client from trying to read localStorage on the server.
    const supabase = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    const [activeJobsCount, activeSourcesCount] = await Promise.all([
      fetchActiveJobsCount(supabase),
      fetchActiveSourcesCount(supabase),
    ]);

    return { activeJobsCount, activeSourcesCount };
  } catch (err) {
    // Belt & suspenders — createClient itself shouldn't throw, but if it does
    // (bad URL, etc.), still return a shape the UI can render.
    logStatsError('client', err);
    return { activeJobsCount: null, activeSourcesCount: null };
  }
}

/*
 * Public entry point. Two-layer cache:
 *
 *   1. `unstable_cache(fn, key, { revalidate: 300 })` — cross-request cache,
 *      5 min TTL. Cheap for the ISR revalidation itself to hit.
 *   2. `cache(unstable_cache(...))` — per-request dedupe. If two islands on
 *      the same render tree both call `getLandingStats()`, one query fires.
 *
 * Tag `landing-stats` lets a future admin action (or a webhook after a large
 * ingest) invalidate cheaply via `revalidateTag('landing-stats')`.
 */
export const getLandingStats = cache(
  unstable_cache(
    async (): Promise<LandingStats> => loadLandingStats(),
    ['landing-stats-v1'],
    { revalidate: 300, tags: ['landing-stats'] },
  ),
);

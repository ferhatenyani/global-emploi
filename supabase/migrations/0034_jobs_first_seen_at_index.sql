-- ============================================================================
-- JobMarket — index jobs.first_seen_at for the notification matcher window.
--
-- Paste into the Supabase SQL editor and run once, AFTER
-- 0033_revoke_latent_default_grants.sql. Idempotent: CREATE INDEX IF NOT EXISTS.
--
-- WHY
--   match_new_jobs (0031_notify_curated_keywords_phrase_match.sql) isolates the
--   new-jobs window with `j.first_seen_at >= p_since AND j.first_seen_at <
--   p_cutoff` over the active partition — but NO index covers first_seen_at.
--   Every jobs index is on posted_date / is_remote / country / the search GIN /
--   expired_at / (source_name,status) — none on first_seen_at. So each notify run
--   seq-scans the whole active partition just to find the window, on top of the
--   O(users × window-jobs × keywords) keyword loop. At a few thousand users that
--   compounds into a multi-second, timeout-prone query.
--
--   A btree on first_seen_at turns the window predicate into an index range scan.
--   Partial on status='active' because the matcher only joins active rows (the
--   RLS/window shape always pins status='active'), so status is constant across
--   the index and first_seen_at alone is the right key — keeping the index small
--   and matching the query shape exactly.
--
-- This is a pure forward-only add: no existing index is dropped, no table
-- rewrite, no lock of consequence (CREATE INDEX on a small free-tier table).
-- ============================================================================

create index if not exists jobs_first_seen_active_idx
  on public.jobs (first_seen_at)
  where status = 'active';

-- ============================================================================
-- Done. Smoke check (should pick the new index in the EXPLAIN plan):
--
--   explain analyze
--     select fingerprint from public.jobs
--      where status='active' and first_seen_at >= now() - interval '8 hours' and first_seen_at < now();
--   -- expect: Index Scan / Bitmap Index Scan on jobs_first_seen_active_idx (no Seq Scan).
-- ============================================================================

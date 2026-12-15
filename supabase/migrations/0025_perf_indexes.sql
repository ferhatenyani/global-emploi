-- ============================================================================
-- JobMarket — performance indexes flagged by the caching/indexing audit.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0024_delete_my_account.sql.
-- Idempotent: every index uses CREATE INDEX IF NOT EXISTS.
--
-- WHY
--   The frontend wiring audit surfaced four real hot-path gaps:
--
--   1. saved_jobs.job_fingerprint and notifications.job_fingerprint are FOREIGN
--      KEY columns with ON DELETE CASCADE to jobs.fingerprint. Postgres does NOT
--      auto-index FK referencing columns. The nightly prune_expired_jobs(30) call
--      (supabase/migrations/0006_schedule_prune.sql, scheduled 03:17 UTC) would
--      seqscan saved_jobs + notifications per deleted job row to fire the cascade.
--      At today's volumes (~hundreds of saved_jobs, ~thousands of notifications)
--      that is fine; both will outgrow that head-room within a few months.
--
--   2. jobs.list filters location via ILIKE '%foo%' on city + region
--      (apps/web/lib/repos/jobRepo.real.ts:113-119). Leading-wildcard ILIKE can
--      never use a btree index — so the planner currently seqscans the active
--      partition to satisfy that filter. A pg_trgm GIN index lets the lookup hit
--      an inverted-index path. Same trick later for profiles.full_name/email
--      (admin user search) — kept out of THIS migration because the admin search
--      surface is barely used yet.
--
-- These are pure forward-only adds; no existing index is dropped, no behaviour
-- changes for existing queries. Drop candidates (e.g. jobs_is_remote_idx vs.
-- jobs_audience_active_idx overlap) should land in a later migration after a
-- week of pg_stat_user_indexes.idx_scan data confirms which partial indexes are
-- actually picked by the planner.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. FK indexes — cover ON DELETE CASCADE from jobs.fingerprint.
--    Both tables also have leading-column indexes on user_id; the
--    *_fingerprint_idx indexes serve the cascade path, NOT the UI list path.
-- ----------------------------------------------------------------------------
create index if not exists saved_jobs_fingerprint_idx
  on public.saved_jobs (job_fingerprint);

create index if not exists notifications_fingerprint_idx
  on public.notifications (job_fingerprint);

-- ----------------------------------------------------------------------------
-- 2. pg_trgm GIN indexes on jobs.city / jobs.region.
--    Partial on status='active' to match the audience-active query shape — the
--    list path always filters on `status='active'` via RLS (see migration 0001
--    final policy) so the partial predicate is always satisfied.
--    gin_trgm_ops makes `ILIKE '%foo%'` index-eligible (~O(log n)+match).
-- ----------------------------------------------------------------------------
create extension if not exists pg_trgm;

create index if not exists jobs_city_trgm_idx
  on public.jobs
  using gin (city gin_trgm_ops)
  where status = 'active';

create index if not exists jobs_region_trgm_idx
  on public.jobs
  using gin (region gin_trgm_ops)
  where status = 'active';

-- ============================================================================
-- Done. Smoke checks (each should pick the new index in the EXPLAIN plan):
--
--   explain analyze
--     select fingerprint from public.jobs
--      where status = 'active' and (city ilike '%paris%' or region ilike '%paris%');
--   -- expect: BitmapOr of two BitmapIndexScan on jobs_{city,region}_trgm_idx.
--
--   explain analyze
--     delete from public.jobs where fingerprint = 'some-real-fingerprint';
--   -- expect: cascade Index Scan on saved_jobs_fingerprint_idx +
--   --         notifications_fingerprint_idx (no Seq Scan).
-- ============================================================================

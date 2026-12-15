-- ============================================================================
-- JobMarket — latest-run-per-source view for the admin dashboard.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0012_ingestion_runs.sql.
-- Idempotent (create-or-replace; revoke/grant are no-ops if already in place).
--
-- WHY
--   sourceRepo (apps/admin, frontend-wiring step 4) needs "the most recent run
--   per source" — fetched/valid/inserted/updated/duration/status — as the admin
--   dashboard's headline. The query is the DISTINCT ON pattern already documented
--   in 0012's footer (line 152). Wrapping it in a view means the repo issues a
--   single plain SELECT, lets Postgres cache the plan, and keeps the admin code
--   one read away from "what's healthy right now."
--
--   Column shape mirrors `ingestion_runs` 1:1 (no renames), so the repo's row
--   mapper to SourceHealth (packages/types) reads one source of truth.
--
-- SECURITY MODEL
--   security_invoker = true means the view runs under the CALLER's privileges,
--   not the view owner's — so the `admins read ingestion runs` RLS policy on
--   the base table (0012) applies through the view. anon sees nothing; an
--   authenticated non-admin sees an empty result; admins see every source.
--   That matches the underlying table's intent without a second policy to maintain.
-- ============================================================================

create or replace view public.source_health_v
  with (security_invoker = true)
as
select distinct on (source_name)
  source_name,
  status,
  fetched,
  valid,
  invalid,
  inserted,
  updated,
  expired,
  duration_ms,
  message,
  created_at as last_run_at
from public.ingestion_runs
order by source_name, created_at desc;

-- The view itself is a relation — needs an explicit SELECT grant for the role.
-- (RLS on the base table still filters which rows that role can see.)
revoke all   on public.source_health_v from anon, authenticated;
grant select on public.source_health_v to authenticated;

-- ============================================================================
-- Sanity checks:
--   -- signed in as admin (or via service_role bypass):
--   select source_name, last_run_at, status, fetched, inserted, updated, duration_ms
--     from public.source_health_v
--    order by last_run_at desc nulls last;
--
--   -- signed in as a non-admin: returns 0 rows (RLS), not a 42501.
-- ============================================================================

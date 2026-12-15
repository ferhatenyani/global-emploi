-- ============================================================================
-- JobMarket — grant the browser roles SELECT on jobs (RLS still gates rows).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0001_init_jobs.sql.
-- Idempotent (grants are no-ops if already present).
--
-- Why this is needed:
--   0001 enables RLS on public.jobs and adds a "public read active jobs" policy.
--   But in Postgres an RLS policy only ever GRANTS access on top of table-level
--   privileges — it never substitutes for them. Without a table GRANT, anon /
--   authenticated get "permission denied for table jobs" (42501) and the policy
--   is never even evaluated. Hosted Supabase normally applies these grants by
--   default; this project's deployment did not, so we make it explicit and
--   reproducible.
--
-- Security note: this is SELECT only, and the existing RLS policy still limits
-- these roles to rows where status = 'active'. They cannot read expired rows,
-- and cannot write. The pipeline (service_role) does NOT get a table grant — it
-- writes exclusively through the SECURITY DEFINER RPCs.
-- ============================================================================

grant select on public.jobs to anon, authenticated;

-- ============================================================================
-- Done. Sanity check (run as anon, e.g. from the app or with the anon key):
--   select count(*) from public.jobs;   -- should return active-job count, not 42501
-- ============================================================================

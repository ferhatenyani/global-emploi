-- ============================================================================
-- JobMarket — nightly housekeeping via the Supabase scheduler (pg_cron).
--
-- Paste this whole file into the Supabase SQL editor and run it once, AFTER
-- 0001_init_jobs.sql (which defines prune_expired_jobs). Idempotent: re-running
-- replaces the schedule rather than duplicating it.
--
-- What this schedules:
--   * prune_expired_jobs(30) — every night, hard-delete rows that have been
--     'expired' for more than 30 days. This is the one piece of upkeep that is
--     pure SQL, so it lives in the database itself instead of the pipeline.
--
-- What this does NOT schedule:
--   * fetch:all — that is a Node/tsx program that calls external job APIs and
--     writes back through the RPCs. pg_cron runs *inside* Postgres and cannot
--     make those outbound HTTP calls or run TypeScript, so the fetch is driven
--     from outside the DB (see .github/workflows/fetch-jobs.yml, every 8h).
--   * the staleness sweep — expire_stale_jobs already runs at the end of every
--     fetch:all, so it needs no separate cron entry.
--
-- Why pg_cron is safe to call this here:
--   prune_expired_jobs is SECURITY DEFINER and its EXECUTE grant is locked to
--   service_role (see 0001). A pg_cron job runs as the role that created it —
--   here the superuser running this migration — which owns the function and so
--   bypasses that grant. No extra grant to anon/authenticated is introduced.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Enable the scheduler. On Supabase this creates the `cron` schema and runs
--    jobs against the `postgres` database. No-op if already enabled.
-- ----------------------------------------------------------------------------
create extension if not exists pg_cron;

-- ----------------------------------------------------------------------------
-- 2. (Re)schedule the nightly prune.
--    Drop any existing entry by name first so this file is safe to re-run on
--    every pg_cron version (the `... from cron.job where jobname = ...` form
--    returns no rows — and so errors nothing — when the job is absent).
--
--    Schedule: 03:17 UTC daily. Deliberately off the 8h fetch slots
--    (00:00 / 08:00 / 16:00 UTC) so the delete never contends with a write run.
--    The odd minute (:17) just avoids the top-of-hour stampede on the platform.
-- ----------------------------------------------------------------------------
select cron.unschedule(jobid)
  from cron.job
 where jobname = 'prune-expired-jobs-nightly';

select cron.schedule(
  'prune-expired-jobs-nightly',
  '17 3 * * *',
  $$ select public.prune_expired_jobs(30); $$
);

-- ============================================================================
-- Done. Sanity checks (run as the same privileged role):
--
--   -- the job is registered and active:
--   select jobname, schedule, active, command
--     from cron.job
--    where jobname = 'prune-expired-jobs-nightly';
--
--   -- after it has run at least once, inspect the outcome:
--   select status, return_message, start_time, end_time
--     from cron.job_run_details
--    where jobid = (select jobid from cron.job
--                    where jobname = 'prune-expired-jobs-nightly')
--    order by start_time desc
--    limit 5;
--
--   -- run it by hand right now (returns rows deleted):
--   select public.prune_expired_jobs(30);
--
-- To remove the schedule later:
--   select cron.unschedule('prune-expired-jobs-nightly');
-- ============================================================================

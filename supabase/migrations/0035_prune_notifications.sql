-- ============================================================================
-- JobMarket — time-based retention for the append-only notifications send log.
--
-- Paste into the Supabase SQL editor and run once, AFTER
-- 0034_jobs_first_seen_at_index.sql. Idempotent (create-or-replace + unschedule-
-- by-name before schedule); safe to re-run.
--
-- WHY
--   notifications is append-only: log_notifications() (0007/0023/0030) inserts a
--   row per (user, job, channel) and never deletes one. Until 0030 the table was
--   trimmed only as a side effect — the ON DELETE CASCADE FK to jobs meant that
--   prune_expired_jobs(30) took the notification rows with it — plus a full clear
--   on account deletion (0024). 0030 deliberately DROPPED that cascade so a
--   notification outlives its job (and snapshots job_title / job_source_url so the
--   history still renders). Correct for the audit log, but it removed the only
--   thing bounding the table: on a few thousand users × a daily digest, the send
--   log now grows without limit on a 500MB tier.
--
--   This adds the missing bound: delete notification rows older than p_days
--   (default 90) WHOSE JOB NO LONGER EXISTS.
--
-- WHY IT IS SAFE (both conditions must hold, and each one carries its own weight)
--   * Only rows whose job is already gone from `jobs` are deleted. match_new_jobs
--     JOINS public.jobs to find candidates, so a job that has been pruned from
--     `jobs` can never be matched again — there is nothing left to re-send. The
--     status='sent' dedup anti-join (0022/0030) therefore stays intact for every
--     job that still exists: those rows are never touched, at any age.
--   * Only rows older than 90 days are deleted, so a just-pruned job's send log
--     still lingers for a full retention window rather than vanishing the night
--     its job is deleted.
--   * Rows for live jobs are always retained. That includes bookmarked jobs:
--     0029 stops prune_expired_jobs from ever deleting a still-saved job, so a
--     saved job's row stays in `jobs` and its notification stays here.
--
--   Ordering: scheduled at 03:42 UTC, AFTER prune_expired_jobs (0006, 03:17), so
--   the night's deletions have already landed in `jobs` and the NOT EXISTS check
--   sees the current state. Off the 8h fetch slots (00:00 / 08:00 / 16:00 UTC).
--
--   SECURITY DEFINER + SET search_path = public + REVOKE/GRANT to service_role
--   only, matching every other maintenance RPC. pg_cron runs the job as the role
--   that created it (the superuser running this file), which owns the function and
--   so bypasses the grant — no new grant to anon/authenticated is introduced.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The retention RPC. Returns the number of rows deleted.
-- ----------------------------------------------------------------------------
create or replace function public.prune_notifications(p_days integer default 90)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.notifications nt
   where nt.created_at < now() - make_interval(days => p_days)
     and not exists (
       select 1 from public.jobs j
        where j.fingerprint = nt.job_fingerprint
     );

  get diagnostics n = row_count;
  return n;
end;
$$;

-- Lock to the service role only, as the other maintenance RPCs are.
revoke all    on function public.prune_notifications(integer) from public;
grant execute on function public.prune_notifications(integer) to service_role;

-- ----------------------------------------------------------------------------
-- 2. Schedule it nightly, after the job prune (0006 @ 03:17 UTC).
--    Drop any existing entry by name first so this file is safe to re-run (the
--    `... from cron.job where jobname = ...` form returns no rows — and so errors
--    nothing — when the job is absent).
-- ----------------------------------------------------------------------------
select cron.unschedule(jobid)
  from cron.job
 where jobname = 'prune-notifications-nightly';

select cron.schedule(
  'prune-notifications-nightly',
  '42 3 * * *',
  $$ select public.prune_notifications(90); $$
);

-- ============================================================================
-- Done. Sanity checks (run as the same privileged role):
--
--   -- the job is registered and active:
--   select jobname, schedule, active, command
--     from cron.job
--    where jobname = 'prune-notifications-nightly';
--
-- Smoke check — an old row for a gone job is pruned; a recent one, and one whose
-- job still exists, are kept. Uses a real user id (any row from auth.users)
-- because notifications.user_id still references auth.users(id) (0002:120).
--
--   -- 1. Three throwaway rows for one user: old+orphan, recent+orphan, old+live.
--   --    The third points at a fingerprint that actually exists in `jobs`.
--   with u as (select id from auth.users limit 1),
--        j as (select fingerprint from public.jobs limit 1)
--   insert into public.notifications
--     (user_id, job_fingerprint, channel, status, created_at)
--   select u.id, 'test-prune-0035-old-orphan',    'email', 'sent', now() - interval '120 days' from u
--   union all
--   select u.id, 'test-prune-0035-recent-orphan', 'email', 'sent', now() - interval '3 days'   from u
--   union all
--   select u.id, j.fingerprint,                   'email', 'sent', now() - interval '120 days' from u, j
--   on conflict do nothing;
--
--   -- 2. Run the retention job.
--   select public.prune_notifications(90);   --> deletes the old orphan (>= 1)
--
--   -- 3. Expect exactly the two keepers to survive; the old orphan is gone.
--   select job_fingerprint, created_at
--     from public.notifications
--    where job_fingerprint like 'test-prune-0035-%'
--       or created_at < now() - interval '90 days';
--   --> 'test-prune-0035-old-orphan' absent;
--   --> 'test-prune-0035-recent-orphan' present (too recent);
--   --> the row for the still-existing job present (its job is alive).
--
--   -- 4. Clean up the leftovers this check created.
--   delete from public.notifications
--    where job_fingerprint like 'test-prune-0035-%';
--   delete from public.notifications
--    where created_at < now() - interval '119 days'
--      and job_fingerprint in (select fingerprint from public.jobs);
--
-- To remove the schedule later:
--   select cron.unschedule('prune-notifications-nightly');
-- ============================================================================

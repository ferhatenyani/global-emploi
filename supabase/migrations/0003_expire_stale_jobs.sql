-- ============================================================================
-- JobMarket — staleness sweep (ARCHITECTURE.md Decision 1C).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0001_init_jobs.sql.
-- Idempotent (create or replace).
--
-- Why this exists, on top of expire_missing_jobs():
--   * expire_missing_jobs(source, ids[]) expires everything for a source not in
--     the just-fetched id list. That is correct ONLY when a run fetches the
--     source's COMPLETE active set. Capped sources (Himalayas/Jobicy pull a
--     freshest window of a much larger board) never do, so running it for them
--     would flap live jobs in and out of 'active' every cycle.
--   * expire_stale_jobs(days) instead expires any active job not RE-SEEN within
--     a grace window (last_seen_at older than `days`). A job that keeps showing
--     up in the freshest window stays active; one that truly vanished ages out.
--     It is also the global net that catches a source going quiet entirely.
--
-- This is distinct from prune_expired_jobs() in 0001: that HARD-DELETES rows
-- already expired for a long time; this one EXPIRES active-but-stale rows.
-- Typical nightly order: fetch → expire_stale_jobs(3) → prune_expired_jobs(30).
-- ============================================================================

create or replace function public.expire_stale_jobs(p_days integer default 3)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.jobs
     set status = 'expired', expired_at = now()
   where status = 'active'
     and last_seen_at < now() - make_interval(days => p_days);

  get diagnostics n = row_count;
  return n;
end;
$$;

-- Pipeline-only (service role), like the other write/maintenance functions.
revoke all on function public.expire_stale_jobs(integer) from public;
grant execute on function public.expire_stale_jobs(integer) to service_role;

-- ============================================================================
-- Done. Sanity check:
--   select count(*) from public.jobs where status='active'
--     and last_seen_at < now() - interval '3 days';   -- what a sweep would expire
-- ============================================================================

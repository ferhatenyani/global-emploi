-- ============================================================================
-- JobMarket — expire active jobs whose POSTING is older than a horizon.
--
-- Paste into the Supabase SQL editor and run once, then invoke it (see bottom).
-- Idempotent (create-or-replace); safe to re-run.
--
-- WHY
--   A job's posted_date is the employer's posting date; first_seen_at is when WE
--   first ingested it. Widening sources (the ATS curated list expanding to 27
--   employers, 2026-06-30) made one fetch ingest each board's ENTIRE backlog of
--   open reqs at once — including evergreen postings dating back to 2018 — all
--   stamped first_seen_at = now() and status = 'active'. Those are not live
--   opportunities; they shouldn't be in the served inventory at all.
--
--   The durable fix is the pipeline's INGEST freshness gate (config.pipeline.
--   maxJobAgeDays, src/pipeline/runSource.ts), which stops aged postings BEFORE
--   upsert — necessary because upsert_jobs resets status to 'active' on conflict,
--   so merely expiring an aged job would be undone on the next fetch that still
--   lists it. This RPC is the COMPANION one-time cleanup for rows already written
--   active before the gate existed; with the gate in place they won't come back.
--
--   It is also reusable as a maintenance net (it fits the expire_*/prune_* family)
--   and may be scheduled if desired, but the ingest gate is the primary control.
--
--   NULL posted_date is left untouched — we have no posting date to judge those by
--   (the staleness sweep, expire_stale_jobs, is the net for go-quiet rows). Only
--   rows with a posted_date demonstrably older than the horizon are expired.
--
--   SECURITY DEFINER + SET search_path + REVOKE/GRANT match the existing
--   maintenance RPCs (expire_missing_jobs, expire_stale_jobs, prune_expired_jobs).
-- ============================================================================

create or replace function public.expire_aged_jobs(p_max_age_days integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.jobs
     set status     = 'expired',
         expired_at = now()
   where status = 'active'
     and posted_date is not null
     and posted_date < now() - make_interval(days => p_max_age_days);
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all    on function public.expire_aged_jobs(integer) from public;
grant execute on function public.expire_aged_jobs(integer) to service_role;

-- ============================================================================
-- Run the one-time cleanup (mirror the pipeline default MAX_JOB_AGE_DAYS = 60):
--   select public.expire_aged_jobs(60);   -- returns the number of rows expired
--
-- Preview first if you like:
--   select count(*) from public.jobs
--   where status = 'active' and posted_date is not null
--     and posted_date < now() - interval '60 days';
-- ============================================================================

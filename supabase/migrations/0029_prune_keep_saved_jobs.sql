-- ============================================================================
-- JobMarket — prune_expired_jobs never deletes a still-bookmarked job.
--
-- Paste into the Supabase SQL editor and run once. Idempotent (create-or-replace);
-- safe to re-run.
--
-- WHY
--   prune_expired_jobs(p_days) (0001) hard-deletes any job expired longer than
--   p_days (default 30). But saved_jobs.job_fingerprint references
--   jobs(fingerprint) ON DELETE CASCADE (0002), so pruning an expired-then-deleted
--   job silently destroys every user's bookmark of it — roughly 30 days after the
--   job expires. A saved job must always stay resolvable: a user pinned it on
--   purpose, and keeping a closed posting they bookmarked is intentional, not a
--   leak. The pinned-row overhang is bounded by real user saves (a tiny set on the
--   free tier), so sparing them costs almost nothing in table size.
--
--   The fix adds a NOT EXISTS guard so the delete skips any job that is still
--   referenced by saved_jobs. Everything else is identical to the 0001 definition:
--   same signature, security definer, search_path, returned row count, and grants.
--   The ON DELETE CASCADE FK stays in place — it's harmless now that the parent row
--   is no longer pruned while saved, and it still cleans up if the parent is removed
--   for some other reason.
-- ============================================================================
create or replace function public.prune_expired_jobs(p_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.jobs j
   where j.status = 'expired'
     and j.expired_at < now() - make_interval(days => p_days)
     and not exists (
       select 1 from public.saved_jobs s
        where s.job_fingerprint = j.fingerprint
     );

  get diagnostics n = row_count;
  return n;
end;
$$;

-- Lock to the service role only, as the other maintenance RPCs are.
revoke all on function public.prune_expired_jobs(integer) from public;
grant execute on function public.prune_expired_jobs(integer) to service_role;

-- ----------------------------------------------------------------------------
-- Sanity check — the rows the guard now spares (run before/after deploying).
-- Count of jobs that WOULD have been pruned by the old definition but are still
-- bookmarked, i.e. exactly the rows the NOT EXISTS clause keeps alive:
--
--   select count(*) from public.jobs j
--    where j.status = 'expired'
--      and j.expired_at < now() - interval '30 days'
--      and exists (select 1 from public.saved_jobs s
--                   where s.job_fingerprint = j.fingerprint);
--
-- For comparison, the full prune-eligible set the OLD definition would delete
-- (the saved subset above is the part now spared):
--
--   select count(*) from public.jobs j
--    where j.status = 'expired'
--      and j.expired_at < now() - interval '30 days';
-- ----------------------------------------------------------------------------

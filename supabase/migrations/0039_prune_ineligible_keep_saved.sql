-- ============================================================================
-- JobMarket — prune_ineligible_jobs never deletes a still-bookmarked job.
--
-- Paste into the Supabase SQL editor and run once. Idempotent
-- (`create or replace`, signature UNCHANGED). Changes NO row on its own — it
-- only narrows what a LATER `prune_ineligible_jobs(true)` is willing to delete.
--
-- WHY NOW
--   `saved_jobs.job_fingerprint references public.jobs(fingerprint) on delete
--   cascade` (0002), so hard-deleting a job silently deletes every bookmark of
--   it. Migration `0029` fixed exactly that for `prune_expired_jobs` — but
--   `prune_ineligible_jobs` (0009) is still a bare
--   `delete from jobs where audience_verdict = 'ineligible'`.
--
--   That gap was harmless while 'ineligible' was a trickle. The
--   sponsored-destination gate (`0037`/`0038`, ARCHITECTURE.md §4d) makes it
--   ~2,700 rows at once, and the §4d runbook, `0037`'s own footer and
--   `.github/workflows/fetch-jobs.yml` all point the operator at this RPC to
--   clean them up. That is the largest prune this project will ever run, and it
--   is the first one where a user could plausibly have bookmarked a row that is
--   about to be judged out of scope (a sponsored role in London or Berlin is a
--   perfectly reasonable thing to have saved before the gate existed).
--
-- WHAT CHANGES
--   The same `not exists (select 1 from saved_jobs …)` guard as `0029`, applied
--   to BOTH branches — the delete AND the dry-run count. Guarding only the
--   delete would make the count a lie in the one direction that matters: it
--   would promise to delete rows it then keeps, so an operator reconciling
--   "dry run said N" against "apply returned M" would see an unexplained gap.
--
--   A bookmarked ineligible job stays in the table but is NOT served: RLS
--   (`0028`) gates anon/auth reads on `audience_verdict <> 'ineligible'`, so it
--   is invisible in listings either way. Keeping the row is what lets the
--   bookmark survive an audience change that would make it eligible again —
--   which is the whole point of storing verdicts recomputably (§4b).
-- ============================================================================
create or replace function public.prune_ineligible_jobs(p_apply boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_apply then
    delete from public.jobs j
     where j.audience_verdict = 'ineligible'
       and not exists (
         select 1 from public.saved_jobs s
          where s.job_fingerprint = j.fingerprint
       );
    get diagnostics n = row_count;
  else
    select count(*) into n
      from public.jobs j
     where j.audience_verdict = 'ineligible'
       and not exists (
         select 1 from public.saved_jobs s
          where s.job_fingerprint = j.fingerprint
       );
  end if;
  return n;
end;
$$;

-- Lock to the service role only, as the other maintenance RPCs are.
-- (`create or replace` preserves existing grants; re-applied so a fresh run
-- lands identically.)
revoke all on function public.prune_ineligible_jobs(boolean) from public;
grant  execute on function public.prune_ineligible_jobs(boolean) to service_role;

-- ============================================================================
-- VERIFY
--   -- how many ineligible rows are protected by a bookmark (expect 0 today,
--   -- and this is the number the count above now excludes):
--   select count(*) from public.jobs j
--    where j.audience_verdict = 'ineligible'
--      and exists (select 1 from public.saved_jobs s
--                   where s.job_fingerprint = j.fingerprint);
--
--   -- dry run still reports, and now under-promises rather than over-promises:
--   select public.prune_ineligible_jobs(false);
-- ============================================================================

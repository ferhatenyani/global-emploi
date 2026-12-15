-- ============================================================================
-- JobMarket — collapse the admin source-card fan-out into a single RPC.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0025_perf_indexes.sql.
-- Idempotent (create-or-replace function + re-applied grants).
--
-- WHY
--   apps/admin/lib/repos/sourceRepo.real.ts:107-130 issues ONE head-count query
--   per source name (currently 6) to populate the "offres actives" tile on each
--   source card. That is 6 round-trips on every load of the admin dashboard —
--   each one re-traverses jobs_source_status_idx for a single source.
--
--   This RPC computes the same aggregate in one Index-Only Scan over
--   jobs_source_status_idx, returning (source_name, n) pairs the caller maps
--   into the same Record<SourceName, number>. PostgREST exposes it as
--   `.rpc('jobs_active_by_source')` so no view + RLS dance is needed.
--
-- SEMANTICS
--   `status = 'active'` mirrors what the prior 9× fan-out counted (see audit
--   recommendation 5). audience_verdict <> 'ineligible' is INTENTIONALLY not
--   applied here — the dashboard tile labels read "Offres actives", not "Offres
--   servies". If the label changes, add a second RPC; do not silently overload.
--
-- SECURITY MODEL
--   SECURITY DEFINER + is_admin() gate, same shape as set_user_role (0018).
--   Anon callers can already SELECT public.jobs WHERE status='active' via RLS,
--   so this aggregate leaks no PII — but locking it to admins keeps the RPC
--   surface uniform (anyone who can call it has the same audit footprint as
--   the rest of the admin RPCs).
-- ============================================================================

create or replace function public.jobs_active_by_source()
returns table (source_name text, n bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
    select j.source_name::text, count(*)::bigint
      from public.jobs j
     where j.status = 'active'
     group by j.source_name
     order by j.source_name;
end;
$$;

revoke all    on function public.jobs_active_by_source() from public;
grant execute on function public.jobs_active_by_source() to authenticated;

-- ============================================================================
-- Done. Sanity check (must be signed in as an admin):
--   select * from public.jobs_active_by_source();
--   -- expect: one row per source_name with a positive n.
--
-- Non-admin probe (must raise 42501):
--   -- (open a separate anon-key session) select * from public.jobs_active_by_source();
-- ============================================================================

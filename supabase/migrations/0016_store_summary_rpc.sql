-- ============================================================================
-- JobMarket — store_summary() read RPC. Forward-only; applies cleanly on a live
-- DB that already ran 0001–0015. Paste into the Supabase SQL editor and run once.
-- Idempotent: create-or-replace function + re-applied grants.
--
-- WHY
--   `inspect:store` is the pipeline's quick health check: per-source row counts
--   (total / active / expired) and the most recent last_seen_at. Against the
--   local JSON store it reads the file; against Supabase it had no equivalent, so
--   there was no live-DB health check at the seam.
--
--   Rather than let the script query the table directly (browsers may only SELECT
--   active rows under RLS, and the pipeline holds the service-role key but is
--   meant to touch the DB ONLY through SECURITY DEFINER RPCs), expose the summary
--   as one read-only RPC with the same lockdown as every write/maintenance RPC.
--   SupabaseJobStore.summarize() calls it; LocalJsonJobStore computes the same
--   shape from its in-memory JSON. The store seam stays the single contract.
--
--   STABLE (not VOLATILE): a pure read, no writes — lets the planner cache it
--   within a statement. SECURITY DEFINER so service_role need not be granted
--   table SELECT (it never is — same stance as the write RPCs).
-- ----------------------------------------------------------------------------
create or replace function public.store_summary()
returns table (
  source_name  text,
  total        bigint,
  active       bigint,
  expired      bigint,
  last_seen_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    j.source_name,
    count(*)                                                  as total,
    count(*) filter (where j.status = 'active')               as active,
    count(*) filter (where j.status = 'expired')              as expired,
    max(j.last_seen_at)                                       as last_seen_at
  from public.jobs j
  group by j.source_name
  order by j.source_name;
$$;

-- ----------------------------------------------------------------------------
-- Lock down — same model as every other RPC: service-role only.
-- ----------------------------------------------------------------------------
revoke all on function public.store_summary() from public;
grant execute on function public.store_summary() to service_role;

-- ============================================================================
-- Done. Sanity check (run with a privileged role / service key):
--   select * from public.store_summary();
--   -- one row per source: source_name, total, active, expired, last_seen_at
-- ============================================================================

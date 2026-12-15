-- ============================================================================
-- JobMarket — floor expire_stale_jobs at the DATABASE (authoritative guard).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0003_expire_stale_jobs.sql.
-- Idempotent (create or replace).
--
-- Why this exists, on top of 0003:
--   * expire_stale_jobs(p_days) expires every active job whose last_seen_at is
--     older than `p_days` days. With NO lower bound, `p_days = 0` resolves to
--     `last_seen_at < now()` — i.e. it would expire EVERY active job in a single
--     statement. A misconfigured caller (EXPIRY_STALE_DAYS=0) or a bad RPC arg
--     could silently wipe the live inventory.
--   * This migration re-creates the function with a guard at the TOP of the body
--     that raises on `p_days < 1`. It is the AUTHORITATIVE guard: the DB stays
--     un-wipeable even if a future caller bypasses the TS-side check in config.ts.
--
-- Migrations are append-only and 0003 is already applied live, so 0003 is NOT
-- edited — this create-or-replace supersedes it. The body is otherwise identical
-- to 0003 (same staleness sweep, same grants).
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
  -- Authoritative floor: a sub-1-day window (especially 0) would expire live
  -- jobs wholesale, so refuse it loudly rather than wipe the table.
  if p_days < 1 then
    raise exception 'expire_stale_jobs: p_days must be >= 1 (got %)', p_days
      using errcode = '22023';   -- invalid_parameter_value
  end if;

  update public.jobs
     set status = 'expired', expired_at = now()
   where status = 'active'
     and last_seen_at < now() - make_interval(days => p_days);

  get diagnostics n = row_count;
  return n;
end;
$$;

-- Pipeline-only (service role), like the other write/maintenance functions.
-- create-or-replace keeps existing grants, but a fresh DB needs them.
revoke all on function public.expire_stale_jobs(integer) from public;
grant execute on function public.expire_stale_jobs(integer) to service_role;

-- ============================================================================
-- Done. Sanity check:
--   select expire_stale_jobs(0);   -- raises 22023 (invalid_parameter_value)
--   select expire_stale_jobs(3);   -- runs normally
-- ============================================================================

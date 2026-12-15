-- ============================================================================
-- JobMarket — P3 security hardening. Forward-only; applies cleanly on a live DB
-- that already ran 0001–0013. Paste into the Supabase SQL editor and run once.
-- Idempotent: create-or-replace, drop-policy-if-exists, and `enable rls` (a
-- no-op when already enabled).
--
-- Two defense-in-depth fixes that don't change any behaviour, only how the
-- guarantees are enforced:
--
--   1. Self-promotion guard (0002) — the profiles UPDATE policy pinned `role`
--      via a bare subquery (`role = (select role from profiles where id = uid)`)
--      that runs UNDER RLS, so it silently depends on the self-read SELECT
--      policy still existing. Re-pin it through a SECURITY DEFINER role_of()
--      helper instead — the same pattern is_admin() already uses for every other
--      cross-row read from inside a policy.
--
--   2. worker_state (0007) — the only table with RLS left DISABLED, protected
--      only by grant-absence. A future blanket `grant select on all tables`
--      would expose it. Enable RLS with NO policies (deny-all); service_role
--      bypasses RLS so the notify worker is unaffected.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. role_of(uuid) — SECURITY DEFINER companion to is_admin(). Returns a user's
--    stored role WITHOUT going through RLS, so the UPDATE check below pins
--    `role` to its current value without depending on the caller's self-read
--    policy (a future policy change could remove it, silently turning the
--    self-promotion guard into a no-op).
-- ----------------------------------------------------------------------------
create or replace function public.role_of(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = p_uid;
$$;

revoke all on function public.role_of(uuid) from public;
grant execute on function public.role_of(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Re-pin the self-promotion guard through role_of(). Drop + recreate the
--    same-named policy so this is safe to re-run.
-- ----------------------------------------------------------------------------
drop policy if exists "users update own profile" on public.profiles;

create policy "users update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id and role = public.role_of(auth.uid()));
  -- prevents a user self-promoting to admin via the UPDATE policy. `role` is
  -- pinned to its stored value via the SECURITY DEFINER role_of() helper (not a
  -- bare subquery), so the guard never silently depends on the self-read policy.

-- ----------------------------------------------------------------------------
-- 3. Deny-all RLS on worker_state (defense in depth; service_role bypasses RLS).
-- ----------------------------------------------------------------------------
alter table public.worker_state enable row level security;

-- ============================================================================
-- Done. Sanity checks (run with a privileged role):
--   -- role_of returns the stored role and is locked down:
--   select public.role_of(auth.uid());
--   -- worker_state now has RLS on with zero policies (deny-all to anon/auth):
--   select relrowsecurity from pg_class where relname = 'worker_state';   -- t
--   select count(*) from pg_policies where tablename = 'worker_state';    -- 0
-- ============================================================================

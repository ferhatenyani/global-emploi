-- ============================================================================
-- JobMarket — profiles.status column + set_user_status RPC for admin suspend.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0026_jobs_active_by_source.sql.
-- Idempotent: add-column-if-not-exists, create-or-replace functions, drop-policy-if-exists.
--
-- WHY
--   The admin surface needs a Suspend/Reactivate flow. Today
--   apps/admin/lib/repos/userRepo.real.ts throws a clean French message because
--   the column does not exist; this migration adds it and gates the mutation
--   behind a SECURITY DEFINER RPC mirroring set_user_role (migration 0018).
--
-- SECURITY MODEL
--   1. profiles.status is a forward-only ENUM-like column ('active'|'suspended')
--      with a CHECK constraint. Default 'active' so every existing profile is
--      unaffected.
--   2. The user-side UPDATE policy ALREADY pins `role` to its stored value via
--      role_of(auth.uid()) (migration 0014). We extend it to ALSO pin `status`
--      via the same SECURITY DEFINER status_of() pattern, so a user can never
--      self-reactivate via the UPDATE path. The whole UPDATE is also gated on
--      status_of(uid) = 'active' — a suspended user can't poison their own row
--      at all (notify_email toggle, locations, etc. are all blocked).
--   3. set_user_status() is admin-gated (is_admin()) + validates the literal
--      value + blocks self-suspend (target_id <> auth.uid()) — no admin can
--      lock themselves out by mistake.
--   4. Hard sign-out is the caller's responsibility (the Next.js middleware
--      checks status on every request and signOut()s a suspended user; see
--      apps/{web,admin}/lib/supabase/middleware.ts). signOut needs admin API
--      access which an RPC does not have.
--
--   The contract: status is the source of truth. RLS + middleware are the two
--   gates that enforce it; the JWT TTL (default 1h) bounds the worst case if
--   middleware is bypassed (direct PostgREST call with a stolen access token).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. status column. Default 'active' covers every existing row. CHECK keeps
--    the column tight; future values (e.g. 'pending_review') need a forward
--    migration that drops + recreates the constraint, on purpose.
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists status text not null default 'active';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_status_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_status_check check (status in ('active', 'suspended'));
  end if;
end $$;

-- Partial index on the (rare) suspended set — keeps the admin "Comptes suspendus"
-- filter cheap without paying a full-table btree cost on the common-path 'active'.
create index if not exists profiles_status_suspended_idx
  on public.profiles (id)
  where status = 'suspended';

-- ----------------------------------------------------------------------------
-- 2. status_of(uid) — SECURITY DEFINER companion to role_of(). Returns the
--    stored status WITHOUT going through RLS, so the UPDATE policy below
--    pins `status` to its current value without depending on the caller's
--    self-read policy.
-- ----------------------------------------------------------------------------
create or replace function public.status_of(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select status from public.profiles where id = p_uid;
$$;

revoke all on function public.status_of(uuid) from public;
grant execute on function public.status_of(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 3. Re-pin the self-update guard to ALSO block status drift and to refuse
--    any write at all from a suspended user. role pin = unchanged from 0014;
--    status pin + suspended-cannot-write gate are the two new predicates.
--    Drop + recreate the same-named policy so this is safe to re-run.
-- ----------------------------------------------------------------------------
drop policy if exists "users update own profile" on public.profiles;

create policy "users update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id and public.status_of(auth.uid()) = 'active')
  with check (
    auth.uid() = id
    and role   = public.role_of(auth.uid())
    and status = public.status_of(auth.uid())
  );
  -- using: row is mine AND I am currently active. A suspended user fails the
  --        policy on every UPDATE — every column, every value.
  -- with check: role + status are both pinned to their stored values, so even
  --             an attacker that bypassed the using clause (impossible today,
  --             but defense in depth) cannot self-promote or self-reactivate.

-- ----------------------------------------------------------------------------
-- 4. set_user_status — the only path admins use to flip the column. Mirrors
--    set_user_role (0018) for is_admin() gating, value validation, error
--    code, and grants. Additional guard: cannot suspend yourself.
-- ----------------------------------------------------------------------------
create or replace function public.set_user_status(target_id uuid, new_status text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if new_status not in ('active', 'suspended') then
    raise exception 'invalid status: %', new_status;
  end if;
  if target_id = auth.uid() then
    raise exception 'cannot change own status';
  end if;
  update public.profiles set status = new_status where id = target_id;
end;
$$;

revoke all    on function public.set_user_status(uuid, text) from public;
grant execute on function public.set_user_status(uuid, text) to authenticated;

-- ============================================================================
-- Done. Sanity checks (run signed in as a real admin):
--
--   -- column + check live:
--   select status, count(*) from public.profiles group by status;
--   -- ('active', N) only, until first suspend.
--
--   -- flip a test user:
--   select public.set_user_status('<some-non-admin-uid>', 'suspended');
--   -- expect: void. profiles.status flipped.
--
--   -- self-suspend rejected:
--   select public.set_user_status(auth.uid(), 'suspended');
--   -- expect: ERROR 'cannot change own status'.
--
--   -- non-admin probe (open an anon-key session):
--   select public.set_user_status('<any>', 'active');
--   -- expect: ERROR 42501 'forbidden'.
--
--   -- suspended user cannot update own profile:
--   -- (sign in as the suspended user, then in the SQL editor or via the app)
--   update public.profiles set notify_email = false where id = auth.uid();
--   -- expect: 0 rows affected (policy USING blocks it).
-- ============================================================================

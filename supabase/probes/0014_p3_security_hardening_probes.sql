-- ============================================================================
-- Behavioral probes for migration 0014 (P3 security hardening).
--
-- NOT a migration — a re-runnable acceptance harness. Run it AFTER 0014 is
-- applied, against a Supabase BRANCH / staging DB (never prod first), in the
-- SQL editor as the owner/postgres role. Every probe runs inside a transaction
-- that ROLLs BACK, so it leaves no trace (the throwaway auth user + profile are
-- created and discarded within the txn).
--
-- Each probe RAISES on failure, so a clean run = all green. The role/claims are
-- simulated the way PostgREST sets them per request:
--   set local role <role>;
--   set local "request.jwt.claims" to '{"sub":"<uuid>","role":"<role>"}';
-- auth.uid() reads `sub` from request.jwt.claims.
--
-- Covers:
--   1. non-admin self-promotion (role='admin') is REJECTED (WITH CHECK);
--      a normal field update on the user's own row still SUCCEEDS.
--   2. role_of() returns the stored role, does not recurse/error, and is
--      NOT callable by anon.
--   3. worker_state direct SELECT is denied to anon and authenticated;
--      service_role reaches it via the SECURITY DEFINER RPCs (set/get_worker_state).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PROBE 1 — self-promotion guard on profiles UPDATE
-- ----------------------------------------------------------------------------
begin;
do $$
declare
  uid uuid := '00000000-0000-0000-0000-0000000000a1';
  new_role text;
  new_name text;
begin
  -- throwaway user + profile (the signup trigger may also create the profile;
  -- upsert defensively so the probe is order-independent).
  insert into auth.users (id, email) values (uid, 'probe1@example.test')
    on conflict (id) do nothing;
  insert into public.profiles (id, email, role) values (uid, 'probe1@example.test', 'user')
    on conflict (id) do update set role = 'user', full_name = null;

  -- become that non-admin authenticated user
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);

  -- 1a. self-promotion must be REJECTED by the WITH CHECK
  begin
    update public.profiles set role = 'admin' where id = uid;
    raise exception 'PROBE 1a FAILED: self-promotion to admin was allowed';
  exception
    when others then
      -- expect an RLS WITH CHECK violation (SQLSTATE 42501); anything else is a surprise
      if sqlstate <> '42501' then
        raise exception 'PROBE 1a FAILED: unexpected error %/% on self-promote', sqlstate, sqlerrm;
      end if;
  end;

  -- 1b. a normal field update on the OWN row must SUCCEED
  update public.profiles set full_name = 'Probe Name' where id = uid;
  select role, full_name into new_role, new_name from public.profiles where id = uid;
  if new_role <> 'user' then
    raise exception 'PROBE 1b FAILED: role changed to % (should still be user)', new_role;
  end if;
  if new_name is distinct from 'Probe Name' then
    raise exception 'PROBE 1b FAILED: normal field update did not stick (full_name=%)', new_name;
  end if;

  reset role;
  raise notice 'PROBE 1 PASSED: self-promotion rejected, normal own-row update succeeded';
end $$;
rollback;

-- ----------------------------------------------------------------------------
-- PROBE 2 — role_of() returns the stored role and is locked down
-- ----------------------------------------------------------------------------
begin;
do $$
declare
  uid uuid := '00000000-0000-0000-0000-0000000000a2';
  got text;
begin
  insert into auth.users (id, email) values (uid, 'probe2@example.test')
    on conflict (id) do nothing;
  insert into public.profiles (id, email, role) values (uid, 'probe2@example.test', 'admin')
    on conflict (id) do update set role = 'admin';

  -- 2a. returns the stored role without recursing/erroring
  select public.role_of(uid) into got;
  if got <> 'admin' then
    raise exception 'PROBE 2a FAILED: role_of returned % (expected admin)', got;
  end if;

  -- 2b. NOT callable by anon
  perform set_config('role', 'anon', true);
  begin
    perform public.role_of(uid);
    reset role;
    raise exception 'PROBE 2b FAILED: anon was able to call role_of()';
  exception
    when insufficient_privilege then
      reset role;  -- expected: EXECUTE revoked from public, anon has no grant
  end;

  raise notice 'PROBE 2 PASSED: role_of() returns stored role and rejects anon';
end $$;
rollback;

-- ----------------------------------------------------------------------------
-- PROBE 3 — worker_state deny-all RLS for anon/authenticated; service_role OK
-- ----------------------------------------------------------------------------
begin;
do $$
declare
  uid uuid := '00000000-0000-0000-0000-0000000000a3';
  cnt int;
begin
  -- structural assertions: RLS on, zero policies
  if not (select relrowsecurity from pg_class where relname = 'worker_state') then
    raise exception 'PROBE 3 FAILED: RLS is not enabled on worker_state';
  end if;
  if (select count(*) from pg_policies where tablename = 'worker_state') <> 0 then
    raise exception 'PROBE 3 FAILED: worker_state has policies (expected deny-all/none)';
  end if;

  -- authenticated: SELECT is denied. With no table grant AND RLS on, the role is
  -- blocked at the privilege layer (42501) — it never even reaches RLS row filtering.
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  begin
    select count(*) into cnt from public.worker_state;
    reset role;
    raise exception 'PROBE 3 FAILED: authenticated could read worker_state';
  exception
    when insufficient_privilege then
      reset role;  -- expected: permission denied (42501)
  end;

  -- anon: same — denied
  perform set_config('role', 'anon', true);
  begin
    select count(*) into cnt from public.worker_state;
    reset role;
    raise exception 'PROBE 3 FAILED: anon could read worker_state';
  exception
    when insufficient_privilege then
      reset role;  -- expected: permission denied (42501)
  end;

  -- service_role: reaches worker_state through the SECURITY DEFINER RPCs only
  -- (0007: the worker never SELECTs the table directly, so service_role has no
  -- table grant — a direct select would 42501). Write then read back via the RPCs.
  perform set_config('role', 'service_role', true);
  perform public.set_worker_state('probe_worker', now());
  if public.get_worker_state('probe_worker') is null then
    raise exception 'PROBE 3 FAILED: service_role could not read its own write via RPC';
  end if;
  reset role;

  raise notice 'PROBE 3 PASSED: worker_state denied to anon/authenticated, service_role OK';
end $$;
rollback;

-- ============================================================================
-- Expected output: three "PROBE n PASSED" notices, no exceptions.
-- ============================================================================

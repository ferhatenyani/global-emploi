-- ============================================================================
-- JobMarket — admin audit log for mutating admin RPCs.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0027_profiles_status.sql.
-- Idempotent: create-if-not-exists for the table, create-or-replace for funcs.
--
-- WHY
--   Today set_user_role (0018) and set_user_status (0027) mutate the
--   profiles row with no trace beyond Supabase's auth event log. A compromised
--   or malicious admin can suspend/promote users with no forensic trail.
--   This migration adds an append-only audit table + a SECURITY DEFINER
--   logger + integrates the logger into both existing admin RPCs so every
--   future admin write goes through one funnel.
--
-- SECURITY MODEL
--   1. admin_audit_log is APPEND-ONLY. RLS allows admin SELECT only; no
--      INSERT/UPDATE/DELETE policy exists, which under RLS means nobody can
--      write through PostgREST — only SECURITY DEFINER functions can. The
--      service_role bypasses RLS and can read/write directly for ops/backfill.
--   2. log_admin_event() is the single write path. It is callable only from
--      inside other SECURITY DEFINER functions (no GRANT to authenticated),
--      so the schema enforces "logs only come from the audited RPCs".
--   3. The two existing admin RPCs (set_user_role, set_user_status) now
--      capture the BEFORE value, mutate, then log the AFTER value + caller
--      metadata. The Route Handler passes IP/UA in `p_metadata` jsonb.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The append-only log. id is bigint (high cardinality), created_at indexed
--    so the admin "recent actions" UI lists in newest-first order cheaply.
-- ----------------------------------------------------------------------------
create table if not exists public.admin_audit_log (
  id           bigserial primary key,
  actor_uid    uuid        not null,
  action       text        not null,
  target_uid   uuid,
  old_value    jsonb,
  new_value    jsonb,
  metadata     jsonb       not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists admin_audit_log_created_at_idx
  on public.admin_audit_log (created_at desc);

create index if not exists admin_audit_log_actor_idx
  on public.admin_audit_log (actor_uid, created_at desc);

create index if not exists admin_audit_log_target_idx
  on public.admin_audit_log (target_uid, created_at desc)
  where target_uid is not null;

-- ----------------------------------------------------------------------------
-- 2. RLS. Admins SELECT-only. No write policy means PostgREST writes are
--    blocked entirely; only SECURITY DEFINER paths (the logger below + the
--    service_role) can INSERT. This is the same model as worker_state.
-- ----------------------------------------------------------------------------
alter table public.admin_audit_log enable row level security;

drop policy if exists "admins read audit log" on public.admin_audit_log;

create policy "admins read audit log"
  on public.admin_audit_log for select
  to authenticated
  using (public.is_admin());

revoke all on table public.admin_audit_log from anon, authenticated;
grant select on table public.admin_audit_log to authenticated;

-- ----------------------------------------------------------------------------
-- 3. log_admin_event — the single write funnel. Intentionally NOT granted to
--    `authenticated`; the only callers are the SECURITY DEFINER admin RPCs
--    below, which run with definer privileges and can call this regardless
--    of the grant. service_role also has access for ops backfill.
-- ----------------------------------------------------------------------------
create or replace function public.log_admin_event(
  p_action     text,
  p_target_uid uuid,
  p_old_value  jsonb,
  p_new_value  jsonb,
  p_metadata   jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.admin_audit_log (actor_uid, action, target_uid, old_value, new_value, metadata)
  values (auth.uid(), p_action, p_target_uid, p_old_value, p_new_value, coalesce(p_metadata, '{}'::jsonb));
end;
$$;

revoke all on function public.log_admin_event(text, uuid, jsonb, jsonb, jsonb) from public;
grant execute on function public.log_admin_event(text, uuid, jsonb, jsonb, jsonb) to service_role;
-- NOTE: no grant to authenticated. The two callers below are SECURITY DEFINER
-- functions and will succeed via owner privilege.

-- ----------------------------------------------------------------------------
-- 4. Re-create set_user_status to capture before/after and log the event.
--    Same auth/value/self-target guards as 0027 — the only delta is the
--    SELECT-old + INSERT-log around the UPDATE. p_metadata is new and
--    defaults to '{}' so existing callers that don't pass it (older Route
--    Handlers) continue to work.
-- ----------------------------------------------------------------------------
create or replace function public.set_user_status(
  target_id  uuid,
  new_status text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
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

  select status into v_old from public.profiles where id = target_id;
  if v_old is null then
    raise exception 'profile % not found', target_id using errcode = 'P0002';
  end if;

  update public.profiles set status = new_status where id = target_id;

  perform public.log_admin_event(
    'set_user_status',
    target_id,
    jsonb_build_object('status', v_old),
    jsonb_build_object('status', new_status),
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all    on function public.set_user_status(uuid, text, jsonb) from public;
grant execute on function public.set_user_status(uuid, text, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Same for set_user_role (0018). Capture old role, log new.
-- ----------------------------------------------------------------------------
create or replace function public.set_user_role(
  target_id  uuid,
  new_role   text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old text;
begin
  if not public.is_admin() then
    raise exception 'forbidden: only admins may change roles' using errcode = '42501';
  end if;
  if new_role not in ('user', 'admin') then
    raise exception 'invalid role: %, expected user|admin', new_role using errcode = '22023';
  end if;

  select role into v_old from public.profiles where id = target_id;
  if v_old is null then
    raise exception 'profile % not found', target_id using errcode = 'P0002';
  end if;

  update public.profiles set role = new_role, updated_at = now() where id = target_id;

  perform public.log_admin_event(
    'set_user_role',
    target_id,
    jsonb_build_object('role', v_old),
    jsonb_build_object('role', new_role),
    coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all    on function public.set_user_role(uuid, text, jsonb) from public;
grant execute on function public.set_user_role(uuid, text, jsonb) to authenticated;

-- ============================================================================
-- Done. Sanity checks (run signed in as a real admin):
--
--   -- table + RLS live, no anon read:
--   select count(*) from public.admin_audit_log;  -- as admin
--   -- expect: 0 initially.
--
--   -- flip + log:
--   select public.set_user_status('<some-non-admin-uid>', 'suspended', '{"src":"sql"}'::jsonb);
--   select actor_uid, action, target_uid, old_value, new_value, metadata
--   from public.admin_audit_log
--   order by created_at desc limit 1;
--   -- expect: one row, action='set_user_status',
--   --        old_value={"status":"active"}, new_value={"status":"suspended"},
--   --        metadata={"src":"sql"}.
--
--   -- non-admin probe — RPC rejects before logging:
--   -- (anon-key session) select public.set_user_status('<any>', 'active');
--   -- expect: 42501 forbidden. No new audit row.
-- ============================================================================

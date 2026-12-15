-- ============================================================================
-- JobMarket — close the admin-audit bypass + revoke a suspended admin's write
-- powers. Forward-only; applies cleanly on a live DB that already ran 0001–0031.
-- Paste into the Supabase SQL editor and run once. Idempotent: drop-if-exists +
-- create-or-replace + re-applied grants.
--
-- This migration is the deliverable of the 2026-07-03 RLS / SQL-policy review
-- (SECURITY.md §4.1). It fixes two issues found by reading 0001–0031 in order:
--
--   F1 (Medium) — STALE PRE-AUDIT RPC OVERLOADS BYPASS THE AUDIT LOG.
--     0018 created set_user_role(uuid, text) and 0027 created
--     set_user_status(uuid, text). 0028 added an admin_audit_log and re-created
--     each RPC with an EXTRA `p_metadata jsonb default '{}'` param so every
--     mutation is logged — but a 3-arg `create ... function` is a NEW overload,
--     it does NOT replace the 2-arg one. So BOTH the audited (3-arg) and the
--     un-audited (2-arg) overloads exist live, both still GRANTed to
--     `authenticated`. Worse, the app itself calls the 2-arg (un-audited) path:
--       * apps/admin/lib/repos/adminRepo.real.ts:32  set_user_role  {target_id, new_role}
--       * apps/admin/app/api/users/[id]/status/route.ts:148 (rollback) set_user_status {target_id, new_status}
--     So real role changes + reactivations currently leave NO audit trail —
--     defeating the exact control 0028 was built for (a malicious/compromised
--     admin acting untraceably). Duplicate overloads can also make PostgREST
--     return PGRST203 ("could not choose the best candidate function").
--     FIX: drop the two 2-arg overloads. PostgREST calls that send only
--     {target_id, new_role|new_status} then resolve to the 3-arg version
--     (p_metadata defaults to '{}'), so the app keeps working AND every call is
--     now audited. No app change required.
--
--   F2 (Low) — A SUSPENDED ADMIN KEEPS WRITE POWERS FOR UP TO THE JWT TTL.
--     is_admin() (0002) checks role='admin' only, not status. 0029 added a
--     `status_of(auth.uid())='active'` gate to the USER-facing mutating RPCs
--     (mark_notification_read, mark_all, delete_my_account) and to saved_jobs,
--     but NOT to the admin RPCs. So a just-suspended admin (whose refresh tokens
--     signOut() killed, but whose access JWT is still valid for ~1h) can keep
--     calling set_user_role / set_user_status against OTHER users. Reads are left
--     unrestricted on purpose (0029's philosophy); this only gates the mutations.
--     FIX: add the same status gate to both admin RPCs. (Alternative considered:
--     fold `and status='active'` into is_admin() itself — broader, also revokes a
--     suspended admin's read-all; left out to keep the change surgical and to
--     honor 0029's "suspension = cannot act, not hidden data".)
--
-- NOT CHANGED HERE (reviewed, no fix needed):
--   * jobs RLS (active + audience_verdict<>'ineligible', 0028_rls_audience_gate) — OK.
--   * per-user profiles/saved_jobs/notifications scoping — OK.
--   * profiles UPDATE role/status pin via role_of()/status_of() (0014/0027) — OK.
--   * worker_state deny-all RLS (0014) — OK.
--   * every SECURITY DEFINER RPC has `set search_path = public`, is REVOKEd from
--     public, and GRANTed only to its intended role — OK.
--   * profiles.email is NOT pinned in the UPDATE WITH CHECK (a user can rewrite
--     their OWN notification email via raw PostgREST). Left as an informational
--     Low: impact is a user redirecting their own digest; the app patch never
--     sends `email`. NOT fixed here because a definer email_of() helper (needed
--     for the policy to evaluate) would itself leak any user's email by UUID to
--     any authenticated caller — a worse PII leak than the thing it closes. If
--     ever pinned, use a fail-closed bare subquery, not a granted helper.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- F1. Drop the un-audited 2-arg overloads. `drop ... (uuid, text)` targets ONLY
--     the 2-arg signature; the audited 3-arg (uuid, text, jsonb) is untouched.
-- ----------------------------------------------------------------------------
drop function if exists public.set_user_role(uuid, text);
drop function if exists public.set_user_status(uuid, text);

-- ----------------------------------------------------------------------------
-- F2. Re-create the audited 3-arg admin RPCs with a suspended-admin write gate.
--     Bodies are byte-for-byte the 0028 versions PLUS the single new check
--     (`status_of(auth.uid()) = 'active'`) right after the is_admin() gate.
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
  -- NEW (F2): a suspended admin cannot mutate. Mirrors 0029's user-RPC gate.
  if public.status_of(auth.uid()) is distinct from 'active' then
    raise exception 'forbidden: suspended admin' using errcode = '42501';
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
  -- NEW (F2): a suspended admin cannot mutate. Mirrors 0029's user-RPC gate.
  if public.status_of(auth.uid()) is distinct from 'active' then
    raise exception 'forbidden: suspended admin' using errcode = '42501';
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

-- ============================================================================
-- Done. Verification:
--
--   -- F1: exactly ONE overload of each now exists (the 3-arg audited one):
--   select p.proname, pg_get_function_identity_arguments(p.oid) as args
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname in ('set_user_role','set_user_status')
--    order by 1, 2;
--   -- expect one row each: (uuid, text, jsonb).
--
--   -- F1: an admin role change now writes an audit row (was silent via 2-arg):
--   --   (as admin) select public.set_user_role('<uid>', 'user');
--   --   select action, old_value, new_value from public.admin_audit_log
--   --     order by created_at desc limit 1;   -- action='set_user_role'
--
--   -- F2: a suspended admin's mutation is refused:
--   --   (admin A suspends admin B, then as B with a still-valid JWT)
--   --   select public.set_user_role('<uid>', 'admin');  -- expect 42501 'suspended admin'
-- ============================================================================

-- ============================================================================
-- JobMarket — admin-only role mutation RPC.
--
-- Paste into the Supabase SQL editor and run once, AFTER every prior migration.
-- Idempotent (create-or-replace; revoke/grant are no-ops if already in place).
--
-- WHY
--   The `profiles` UPDATE policy (0002) pins `role` in WITH CHECK:
--       with check (auth.uid() = id and role = (select role from profiles where id = auth.uid()))
--   so even an admin cannot flip another user's role through a plain UPDATE —
--   the row's `role` must equal the *caller*'s current role, which forbids
--   promoting a user. That guard is what stops a user from self-promoting.
--
--   To still let admins promote/demote, we punch a single hole: a SECURITY DEFINER
--   function with an is_admin() guard inside. The DEFINER ownership bypasses the
--   profiles RLS UPDATE policy; the explicit guard re-imposes "admins only".
--   Non-admins get 42501 (insufficient_privilege).
--
--   Required by the frontend-wiring step-4 adminRepo.suspend / promote path
--   (FRONTEND_WIRING.md step 4 + BACKEND_TODO.md gap 1).
-- ============================================================================

create or replace function public.set_user_role(target_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Admin-only. is_admin() is itself SECURITY DEFINER (0002) so it reads
  -- profiles.role without re-triggering RLS on this call.
  if not public.is_admin() then
    raise exception 'forbidden: only admins may change roles' using errcode = '42501';
  end if;

  -- Mirror the profiles_role_chk CHECK constraint (0002 line 97) so an invalid
  -- role fails fast with a clear message instead of a check-constraint violation.
  if new_role not in ('user', 'admin') then
    raise exception 'invalid role: %, expected user|admin', new_role using errcode = '22023';
  end if;

  update public.profiles
     set role = new_role,
         updated_at = now()
   where id = target_id;

  -- No-op if target_id doesn't exist — fail explicitly so a stale UI doesn't
  -- silently succeed against a deleted user.
  if not found then
    raise exception 'profile % not found', target_id using errcode = 'P0002';
  end if;
end;
$$;

revoke all  on function public.set_user_role(uuid, text) from public;
grant execute on function public.set_user_role(uuid, text) to authenticated;

-- ============================================================================
-- Sanity checks:
--   -- signed in as admin:
--   select public.set_user_role('<some-user-uuid>', 'user');   -- void
--   select id, role from public.profiles where id = '<some-user-uuid>';
--
--   -- signed in as a non-admin (should error 42501):
--   select public.set_user_role('<some-user-uuid>', 'admin');
-- ============================================================================

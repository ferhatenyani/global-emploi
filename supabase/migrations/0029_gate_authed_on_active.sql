-- ============================================================================
-- JobMarket — gate authenticated mutating paths on profiles.status='active'.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0028_admin_audit_log.sql.
-- Idempotent: drop-policy-if-exists + create-or-replace functions.
--
-- WHY (M1 of the security audit, partial)
--   When an admin suspends a user, the Route Handler calls
--   auth.admin.signOut(uid) which kills every refresh token. But the user's
--   existing access JWT keeps working for up to JWT TTL (default 1h) against
--   PostgREST and against any SECURITY DEFINER RPC granted to `authenticated`.
--   The middleware status check catches cookie-bound nav (with a 30s cache),
--   but a stolen / curl-replayed access token bypasses the middleware entirely.
--
--   This migration tightens the DB-side check:
--     * profiles UPDATE policy: already pinned to status='active' (0027).
--     * saved_jobs FOR ALL policy: now also requires status_of(auth.uid())='active'.
--     * mark_notification_read: refuses if caller is suspended.
--     * mark_all_notifications_read: same.
--     * delete_my_account: same (suspended users cannot self-delete and slip
--       the audit log; admin reactivation or hard delete is required).
--
--   Reads stay unrestricted — a suspended user can still SELECT their own data
--   (profile, saved jobs, notifications). This matches the UX expectation
--   that suspension is "you can no longer act", not "we hid your data".
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. saved_jobs — replace the FOR ALL policy with one that also gates on
--    active status. The original (migration 0002) was:
--      using      (auth.uid() = user_id)
--      with check (auth.uid() = user_id)
--    A suspended user could insert / delete bookmarks. We add the active gate
--    on both USING and WITH CHECK.
-- ----------------------------------------------------------------------------
drop policy if exists "users manage own bookmarks" on public.saved_jobs;

create policy "users manage own bookmarks"
  on public.saved_jobs for all
  to authenticated
  using      (auth.uid() = user_id and public.status_of(auth.uid()) = 'active')
  with check (auth.uid() = user_id and public.status_of(auth.uid()) = 'active');

-- ----------------------------------------------------------------------------
-- 2. mark_notification_read — same is_admin-style guard, but inverted.
-- ----------------------------------------------------------------------------
create or replace function public.mark_notification_read(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  if public.status_of(auth.uid()) <> 'active' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select user_id into v_owner from public.notifications where id = p_id;
  if v_owner is null then
    raise exception 'notification not found: %', p_id;
  end if;
  if v_owner <> auth.uid() then
    raise exception 'forbidden';
  end if;
  update public.notifications
     set read_at = now()
   where id = p_id and read_at is null;
  return p_id;
end;
$$;

revoke all     on function public.mark_notification_read(uuid) from public;
grant execute  on function public.mark_notification_read(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. mark_all_notifications_read — same.
-- ----------------------------------------------------------------------------
create or replace function public.mark_all_notifications_read()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if public.status_of(auth.uid()) <> 'active' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.notifications
     set read_at = now()
   where user_id = auth.uid()
     and read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all     on function public.mark_all_notifications_read() from public;
grant execute  on function public.mark_all_notifications_read() to authenticated;

-- ----------------------------------------------------------------------------
-- 4. delete_my_account — same. A suspended user wanting to delete must be
--    reactivated first (or wiped via service_role); this prevents the case
--    where a malicious party who stole a still-valid access token can
--    self-delete a suspended account before the admin can review it.
-- ----------------------------------------------------------------------------
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated';
  end if;
  if public.status_of(v_uid) <> 'active' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  delete from public.notifications where user_id = v_uid;
  delete from public.saved_jobs    where user_id = v_uid;
  delete from public.profiles      where id      = v_uid;
end;
$$;

revoke all     on function public.delete_my_account() from public;
grant execute  on function public.delete_my_account() to authenticated;

-- ============================================================================
-- Done. Sanity checks:
--
--   -- as a suspended user (sign in, then admin flips your status):
--   select public.mark_all_notifications_read();        -- expect: 42501 forbidden
--   insert into public.saved_jobs (user_id, job_fingerprint) values (auth.uid(), '<any-fp>');
--                                                       -- expect: 0 rows / policy
--   select public.delete_my_account();                  -- expect: 42501 forbidden
--
--   -- as an active user, all of the above succeed as before.
-- ============================================================================

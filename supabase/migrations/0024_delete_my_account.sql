-- ============================================================================
-- JobMarket — delete_my_account() RPC for the web /profile "Supprimer mon compte".
--
-- Paste into the Supabase SQL editor and run once, AFTER 0023_notifications_read_at.sql.
-- Idempotent: create-or-replace function + re-applied grants.
--
-- WHY
--   The marketing FAQ promises "vous pouvez exporter ou supprimer votre compte
--   à tout moment depuis les paramètres". The web /profile page had neither.
--   This RPC backs the delete half: a signed-in user can wipe their own
--   profile row and dependent rows (saved_jobs, notifications). The auth.users
--   row itself is deleted via supabase.auth.admin.deleteUser(), which requires
--   the service-role key and therefore lives in a Next.js Route Handler — this
--   migration only handles the public-schema cleanup.
--
-- SECURITY MODEL
--   SECURITY DEFINER + checks auth.uid() is not null. A user can only delete
--   their own data. Deleting auth.users itself is out of scope (see above).
--
--   ON DELETE CASCADE on profiles.id -> auth.users.id and on saved_jobs.user_id
--   -> profiles.id already exist (migration 0002); deleting from profiles will
--   cascade to saved_jobs. Notifications has a user_id FK to auth.users with
--   ON DELETE CASCADE too, so the Route Handler's auth.admin.deleteUser will
--   clear them when it runs after this RPC. We delete notifications here
--   defensively in case the Route Handler step fails — keeps the user's
--   notifications from outliving their profile.
-- ============================================================================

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

  -- Explicit cleanup of dependents. CASCADE on profiles would also do these,
  -- but spelling them out makes the wipe loud + survives schema drift.
  delete from public.notifications where user_id = v_uid;
  delete from public.saved_jobs    where user_id = v_uid;
  delete from public.profiles      where id      = v_uid;
end;
$$;

revoke all   on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;

-- ============================================================================
-- Done. After the RPC, the web app must also call supabase.auth.admin.deleteUser(uid)
-- from a server route (service-role) to wipe the auth.users row. Without that
-- step the user could still sign in (with no profile row) until they sign out.
--
-- Sanity check (do NOT run on a real user):
--   select public.delete_my_account();   -- raises 'not authenticated' if no session
-- ============================================================================

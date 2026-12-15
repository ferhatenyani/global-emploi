-- ============================================================================
-- JobMarket — notifications.read_at column + mark-read RPCs for the web app.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0019_source_health_v.sql.
-- Idempotent: add-column-if-not-exists, create-or-replace functions, re-applied grants.
--
-- WHY
--   The web app's /notifications surface needs "mark as read" / "mark all as read"
--   and the bell icon in the app shell needs an unread badge. Today notifications
--   only has a `status` column ('pending' | 'sent' | 'failed') which is owned by
--   the worker (src/notify) — it cannot encode user-side read state. Adding
--   read_at as a nullable timestamptz keeps the worker's status semantics
--   untouched and lets the UI ask "unread = sent AND read_at IS NULL".
--
-- SECURITY MODEL
--   * RLS on notifications already restricts SELECT to owner (user_id = auth.uid())
--     or admin. The mark-read RPCs are SECURITY DEFINER and re-check ownership
--     inside, so a user can only mark their own rows read.
--   * A user can never set read_at on someone else's notification.
-- ============================================================================

-- 1. Column. Nullable timestamptz — NULL means unread.
alter table public.notifications
  add column if not exists read_at timestamptz;

-- "Unread bell badge" query: many notifications per user, only a few unread at a
-- time. Partial index on read_at IS NULL keeps the COUNT path tiny.
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id)
  where read_at is null;

-- ----------------------------------------------------------------------------
-- 2. mark_notification_read(id) — flip a single notification to read.
--    Returns the notification id on success; raises on a foreign-row attempt
--    (the policy would also block it, but raising is louder than a no-op update).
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
  select user_id into v_owner
    from public.notifications
   where id = p_id;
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

-- ----------------------------------------------------------------------------
-- 3. mark_all_notifications_read() — bulk-mark everything for the caller.
--    Returns the number of rows flipped. Useful for the "Marquer tout comme lue"
--    button + the bell icon's "clear" action.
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
  update public.notifications
     set read_at = now()
   where user_id = auth.uid()
     and read_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. Lock down — authenticated users call these RPCs; service_role unused.
-- ----------------------------------------------------------------------------
revoke all on function public.mark_notification_read(uuid)       from public;
revoke all on function public.mark_all_notifications_read()      from public;
grant execute on function public.mark_notification_read(uuid)    to authenticated;
grant execute on function public.mark_all_notifications_read()   to authenticated;

-- ============================================================================
-- Done. Sanity checks (run signed in as a user with at least one notification):
--   select id, status, read_at from public.notifications where user_id = auth.uid() order by created_at desc limit 5;
--   select public.mark_notification_read('<some-id>');
--   select public.mark_all_notifications_read();
--   select count(*) from public.notifications where user_id = auth.uid() and read_at is null;
-- ============================================================================

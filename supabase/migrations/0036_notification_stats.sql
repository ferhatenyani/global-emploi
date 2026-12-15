-- ============================================================================
-- JobMarket — admin aggregate stats for /admin/notifications.
--
-- Paste into the Supabase SQL editor and run once, AFTER
-- 0035_prune_notifications.sql. Idempotent (create-or-replace + re-applied
-- grants); safe to re-run.
--
-- WHY
--   The admin notifications page was pulling `notifications` with
--   `pageSize: 500` on every mount just to compute six counters (byStatus,
--   byChannel, sent24h, failed24h, total) in JavaScript. Once the send log
--   exceeds a few thousand rows that becomes a heavy PostgREST call — and
--   worse, the numbers are already wrong (capped at the first 500 rows and
--   biased by whatever `order by created_at desc` returned first). Compute
--   the counters server-side in a single scan.
--
--   The aggregate is intentionally simple SQL (no CTE, one pass): the small
--   500MB tier fits every current row in memory for the counting query, and a
--   partial index on `read_at IS NULL` (0023) already speeds the "unread"
--   case. If the table grows large enough that the FULL scan starts to hurt
--   we'll add an index on `(status, created_at)` — deferred until measured.
--
-- WHAT IT RETURNS
--   One row of counters, matching the shape AdminNotificationStats expects on
--   the client. `read` is the user-side flag (status='sent' AND read_at IS NOT
--   NULL); `sent` here is the delivery-layer status. Keeping both counters
--   distinct means the admin can see "delivered" independently from
--   "delivered AND opened".
--
-- SECURITY MODEL
--   SECURITY DEFINER + SET search_path = public. The admin surface hits
--   /admin/notifications behind is_admin() UI gating, but the RPC checks the
--   caller's role directly (auth.uid() must resolve to a profile with
--   role='admin'), so a leaked auth token can't hit the aggregate without an
--   admin role. Not exposed to anon.
-- ============================================================================

create or replace function public.notification_stats()
returns table (
  total     bigint,
  queued    bigint,
  sent      bigint,   -- delivery-layer status ('sent'), regardless of read_at
  failed    bigint,
  read      bigint,   -- 'sent' AND read_at is not null (user opened it)
  email     bigint,
  whatsapp  bigint,
  sent_24h   bigint,  -- delivered in the last 24h (sent_at within window)
  failed_24h bigint,  -- attempted-and-failed in the last 24h (created_at)
  read_24h   bigint   -- opened in the last 24h (read_at within window)
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_since timestamptz := now() - interval '24 hours';
begin
  -- Enforce admin: is_admin() is the same helper every admin RLS policy uses.
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return query
  select
    count(*)                                                          as total,
    count(*) filter (where n.status = 'pending')                      as queued,
    count(*) filter (where n.status = 'sent')                         as sent,
    count(*) filter (where n.status = 'failed')                       as failed,
    count(*) filter (where n.status = 'sent' and n.read_at is not null) as read,
    count(*) filter (where n.channel = 'email')                       as email,
    count(*) filter (where n.channel = 'whatsapp')                    as whatsapp,
    count(*) filter (where n.status = 'sent'  and n.sent_at    >= v_since) as sent_24h,
    count(*) filter (where n.status = 'failed' and n.created_at >= v_since) as failed_24h,
    count(*) filter (where n.read_at is not null and n.read_at   >= v_since) as read_24h
    from public.notifications n;
end;
$$;

revoke all    on function public.notification_stats() from public;
grant execute on function public.notification_stats() to authenticated;

-- ============================================================================
-- Done. Sanity checks (run signed in as an admin):
--   select * from public.notification_stats();
--   --> one row of bigints matching what the /admin/notifications header shows
--
-- A non-admin caller must see 'forbidden' (SQLSTATE 42501):
--   -- signed in as a regular user:
--   select * from public.notification_stats();
--   --> ERROR:  forbidden
-- ============================================================================

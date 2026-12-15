-- ============================================================================
-- JobMarket — make log_notifications() UPGRADE a prior 'failed' row to 'sent'
-- instead of dropping the new outcome on conflict.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0022_notify_dedup_sent_only.sql.
-- Idempotent (create-or-replace; signature unchanged from 0007).
--
-- WHY
--   This is the SECOND half of 0007's documented upgrade path (the first half —
--   "make match_new_jobs' dedup ignore status='failed'" — shipped as 0022). With
--   only 0022, a window that FAILED then later SUCCEEDED was recorded wrong: the
--   first attempt logged (user, job) as 'failed', and the successful retry's
--   `on conflict ... do nothing` then SILENTLY KEPT the stale 'failed' row. Two
--   consequences:
--     1. The notifications audit table claims a delivered digest 'failed'.
--     2. 0022's dedup safety net suppresses only status='sent', so a
--        delivered-but-mislabelled-'failed' (user, job) is NOT actually protected
--        against a re-send if it is ever re-matched (e.g. a watermark reset / an
--        overlapping window) — defeating the very net 0022 relies on.
--
--   FIX: on conflict, UPDATE the row to the new outcome — but NEVER downgrade a row
--   that is already 'sent' (the `where notifications.status <> 'sent'` guard), and
--   preserve its original sent_at. So:
--     * 'failed' -> 'sent'  : upgraded, sent_at stamped (heals the audit + the net);
--     * 'failed' -> 'failed': error refreshed;
--     * 'sent'   -> anything: left untouched (a sent digest can never be un-sent,
--        and once sent the job is past the watermark so this is defence in depth).
--
--   `distinct on (user_id, job_fingerprint)` dedups within a single batch so the
--   switch from DO NOTHING to DO UPDATE can't hit "ON CONFLICT DO UPDATE command
--   cannot affect row a second time" if a batch ever carries a duplicate pair
--   (match_new_jobs yields unique pairs today; this keeps it robust regardless).
--   The tiebreak prefers a 'sent' duplicate over a 'failed' one.
--
--   SECURITY DEFINER + SET search_path = public + REVOKE/GRANT match the existing
--   RPCs; signature is unchanged from 0007 so grants are preserved (re-applied for
--   belt-and-suspenders).
--
--   NOTE: applying this does not retroactively rewrite existing 'failed' rows — they
--   are healed to 'sent' the next time the same (user, job) is logged as delivered
--   (which the held-window retry does on its first successful run).
-- ============================================================================

create or replace function public.log_notifications(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  insert into public.notifications (user_id, job_fingerprint, channel, status, error, sent_at)
  select distinct on (x.user_id, x.job_fingerprint)
    x.user_id,
    x.job_fingerprint,
    'email',
    x.status,
    x.error,
    case when x.status = 'sent' then now() else null end
  from jsonb_to_recordset(p_rows) as x(
    user_id         uuid,
    job_fingerprint text,
    status          text,
    error           text
  )
  order by x.user_id, x.job_fingerprint, (x.status = 'sent') desc
  on conflict (user_id, job_fingerprint, channel) do update
    set status  = excluded.status,
        error   = excluded.error,
        -- stamp sent_at on an upgrade to 'sent'; otherwise keep what's there (so a
        -- later 'failed' re-log can't blank a real delivery timestamp).
        sent_at = case when excluded.status = 'sent' then now() else public.notifications.sent_at end
    where public.notifications.status <> 'sent';  -- never downgrade a delivered row

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all    on function public.log_notifications(jsonb) from public;
grant execute on function public.log_notifications(jsonb) to service_role;

-- ============================================================================
-- Done. Sanity check (privileged role): log a (user, job) twice and confirm the
-- 'failed' row upgrades to 'sent' but a 'sent' row is never downgraded.
-- ============================================================================

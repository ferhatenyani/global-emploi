-- ============================================================================
-- JobMarket — a notification must OUTLIVE the job it refers to.
--
-- Paste into the Supabase SQL editor and run once. Idempotent (drop-if-exists,
-- add-column-if-not-exists, create-or-replace); safe to re-run.
--
-- WHY
--   notifications.job_fingerprint references jobs(fingerprint) ON DELETE CASCADE
--   (0002:121). prune_expired_jobs(30) (scheduled nightly, 0006) hard-deletes a
--   job ~30 days after it expires, and the cascade then DESTROYS every
--   notification row that referenced it. A notification is an append-only audit
--   record of "we emailed user U about job J at time T" — it must survive the
--   job. Two concrete failures of the cascade:
--     (a) The send-log the web app / admin dashboard treat as the source of truth
--         silently erodes — delivered-digest history vanishes a month after each
--         job closes.
--     (b) match_new_jobs' dedup anti-join suppresses a (user, job) pair only while
--         a status='sent' notification row exists. If a job with a stable
--         external_id reappears AFTER its row (and thus its notification) was
--         pruned, the anti-join no longer fires and the SAME user can be
--         re-emailed the SAME job. Keeping the notification row keeps the dedup
--         net intact regardless of the job's lifecycle.
--
--   FIX — three parts, one migration:
--     1. Drop the ON DELETE CASCADE FK so a pruned/deleted job can no longer take
--        its notification history with it. job_fingerprint stays `text not null`
--        (an audit row always names its job). The notifications_dedup_idx unique
--        index (user_id, job_fingerprint, channel) is independent of the FK, so
--        de-duplication is completely unaffected.
--     2. Add a small job snapshot (job_title, job_source_url) so the admin/web
--        history still RENDERS after the job row is gone. Nullable: existing rows
--        backfill to null (acceptable — they predate the snapshot and their jobs
--        may already be pruned), new rows are populated at log time.
--     3. Populate the snapshot in log_notifications() at log time, when the job is
--        still active and present. This is the ONLY change to the 0023 function
--        body: a LEFT JOIN onto public.jobs to pull title/source_url into the two
--        new columns, plus a conflict-time refresh that fills them only when null.
--        Every other behavior from 0023 is preserved verbatim (distinct-on dedup
--        within a batch, failed->sent upgrade, never downgrade a 'sent' row, keep
--        a real sent_at). The worker (src/notify/*) and match_new_jobs are
--        UNCHANGED — the worker still sends {user_id, job_fingerprint, status,
--        error}; the snapshot is filled entirely in SQL.
--
--   SECURITY DEFINER + SET search_path = public + REVOKE/GRANT match the existing
--   RPCs; the function signature is unchanged from 0007/0023 so grants are
--   preserved (re-applied for belt-and-suspenders).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Drop the ON DELETE CASCADE FK — notifications no longer die with their job.
--    `notifications_job_fingerprint_fkey` is the Postgres default name for the
--    inline column FK declared at 0002:121; drop-if-exists makes this a no-op if
--    it was ever renamed or already removed.
-- ----------------------------------------------------------------------------
alter table public.notifications
  drop constraint if exists notifications_job_fingerprint_fkey;

-- ----------------------------------------------------------------------------
-- 2. Add the job snapshot columns. Nullable; existing rows backfill to null.
-- ----------------------------------------------------------------------------
alter table public.notifications
  add column if not exists job_title      text;
alter table public.notifications
  add column if not exists job_source_url text;

-- ----------------------------------------------------------------------------
-- 3. log_notifications() — same as 0023, plus snapshot the job's title/source_url
--    at log time (the job is active when we notify, so they're present).
-- ----------------------------------------------------------------------------
create or replace function public.log_notifications(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  insert into public.notifications
    (user_id, job_fingerprint, channel, status, error, sent_at, job_title, job_source_url)
  select distinct on (x.user_id, x.job_fingerprint)
    x.user_id,
    x.job_fingerprint,
    'email',
    x.status,
    x.error,
    case when x.status = 'sent' then now() else null end,
    j.title,       -- snapshot: job is active at notify time, so present
    j.source_url
  from jsonb_to_recordset(p_rows) as x(
    user_id         uuid,
    job_fingerprint text,
    status          text,
    error           text
  )
  left join public.jobs j on j.fingerprint = x.job_fingerprint
  order by x.user_id, x.job_fingerprint, (x.status = 'sent') desc
  on conflict (user_id, job_fingerprint, channel) do update
    set status  = excluded.status,
        error   = excluded.error,
        -- stamp sent_at on an upgrade to 'sent'; otherwise keep what's there (so a
        -- later 'failed' re-log can't blank a real delivery timestamp).
        sent_at = case when excluded.status = 'sent' then now() else public.notifications.sent_at end,
        -- backfill the snapshot if an earlier log (e.g. a 'failed' attempt before
        -- the job was deleted) left it null; never overwrite a captured value.
        job_title      = coalesce(public.notifications.job_title, excluded.job_title),
        job_source_url = coalesce(public.notifications.job_source_url, excluded.job_source_url)
    where public.notifications.status <> 'sent';  -- never downgrade a delivered row

  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all    on function public.log_notifications(jsonb) from public;
grant execute on function public.log_notifications(jsonb) to service_role;

-- ============================================================================
-- Done. Sanity check (privileged role) — confirm a notification survives the
-- deletion of its job with the snapshot still populated:
--
--   -- 1. Insert a throwaway active job.
--   select public.upsert_jobs($$[{
--     "fingerprint": "test-outlive-0030",
--     "source_name": "remotive",
--     "source_external_id": "test-outlive-0030",
--     "title": "Outlive Test Job",
--     "source_url": "https://example.com/outlive-0030"
--   }]$$::jsonb);
--
--   -- 2. Log a delivered notification for it (any real user id will do).
--   select public.log_notifications($$[{
--     "user_id": "00000000-0000-0000-0000-000000000000",
--     "job_fingerprint": "test-outlive-0030",
--     "status": "sent",
--     "error": null
--   }]$$::jsonb);
--
--   -- 3. Delete the job, the way prune_expired_jobs eventually would.
--   delete from public.jobs where fingerprint = 'test-outlive-0030';
--
--   -- 4. The notification must STILL be here, with the snapshot intact
--   --    (pre-0030 this returned zero rows — the cascade ate it).
--   select job_fingerprint, status, job_title, job_source_url
--     from public.notifications
--    where job_fingerprint = 'test-outlive-0030';
--   --> 1 row: 'sent', 'Outlive Test Job', 'https://example.com/outlive-0030'
--
--   -- 5. Clean up the test notification row.
--   delete from public.notifications where job_fingerprint = 'test-outlive-0030';
-- ============================================================================

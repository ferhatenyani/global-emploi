-- ============================================================================
-- JobMarket — make the notification matcher dedup on SUCCESSFUL sends only.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0021_notify_eligibility_gate.sql.
-- Idempotent (create-or-replace; the signature is unchanged from 0017/0021).
--
-- WHY
--   This is the documented upgrade path from 0007's log_notifications() note
--   ("make match_new_jobs' dedup ignore status='failed'"). It is the DB half of
--   the worker's "hold the watermark on a total send failure" fix (src/notify/
--   worker.ts step 5).
--
--   The problem: every send result — including FAILURES — is logged to
--   `notifications` (logResult), and the old dedup anti-join excluded ANY existing
--   (user, job, channel='email') row regardless of status. So when a whole-run
--   Resend outage made the worker HOLD its watermark to retry the window, the
--   retried run re-matched NOTHING: the 'failed' rows from the outage suppressed
--   every pair. Holding the watermark was a silent no-op.
--
--   The fix: the anti-join now suppresses a (user, job) pair only when a prior
--   notification row exists with status = 'sent'. 'failed' (and any non-'sent')
--   attempts no longer block a re-match, so a held window genuinely retries on the
--   next run. A genuinely-already-sent digest is still protected end-to-end: the
--   worker's stable per-(user, window) Idempotency-Key makes any duplicate Resend
--   call a safe 24h dedupe.
--
--   EVERYTHING ELSE is byte-for-byte the 0021 definition: the RETURNS TABLE
--   signature (incl. full_name from 0017), the eligibility gate
--   (audience_verdict <> 'ineligible' from 0021), the keyword tsquery hit, and the
--   remote-or-keyword location rule. Only the status predicate on the dedup
--   anti-join changes.
--
--   audience_verdict is NOT NULL DEFAULT 'unknown' with a CHECK (migration 0009),
--   so `<> 'ineligible'` keeps exactly 'eligible' + 'unknown' (no NULL surprise).
--   notifications.status is written only as 'sent'/'failed' by log_notifications
--   (0007), so `status = 'sent'` is well-defined.
--
--   Signature unchanged from 0021, so CREATE OR REPLACE is sufficient — grants are
--   preserved; we re-REVOKE/GRANT anyway for belt-and-suspenders.
-- ============================================================================

create or replace function public.match_new_jobs(p_since timestamptz, p_cutoff timestamptz)
returns table (
  user_id         uuid,
  email           text,
  full_name       text,
  job_fingerprint text,
  title           text,
  company         text,
  city            text,
  country         text,
  is_remote       text,
  source_name     text,
  source_url      text,
  posted_date     timestamptz,
  first_seen_at   timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id            as user_id,
    p.email,
    p.full_name,
    j.fingerprint   as job_fingerprint,
    j.title, j.company, j.city, j.country, j.is_remote,
    j.source_name, j.source_url, j.posted_date, j.first_seen_at
  from public.profiles p
  join public.domains  d on d.id = p.domain_id
  join public.jobs     j
    on j.status = 'active'
   and j.first_seen_at >= p_since
   and j.first_seen_at <  p_cutoff
   -- eligibility gate: never email a confirmed-out-of-scope job. Mirrors the ingest
   -- gate (SupabaseJobStore.upsertMany): drop 'ineligible', keep 'unknown'/'eligible'.
   and j.audience_verdict <> 'ineligible'
  where p.notify_email = true
    and p.email is not null
    -- keyword hit (empty-keyword domains match nothing)
    and exists (
          select 1 from unnest(d.keywords) k
          where btrim(k) <> ''
            and j.search @@ plainto_tsquery('simple', k)
        )
    -- location rule (empty preference => no filter; remote always passes)
    and (
          cardinality(p.preferred_locations) = 0
          or j.is_remote = 'remote'
          or exists (
               select 1 from unnest(p.preferred_locations) loc
               where btrim(loc) <> ''
                 and (j.city ilike '%' || loc || '%' or j.country ilike '%' || loc || '%')
             )
        )
    -- dedup safety net: suppress a (user, job) pair only when it was already
    -- SENT on this channel. A prior 'failed' (or any non-'sent') attempt no
    -- longer blocks re-match, so a watermark held after a total send failure
    -- actually retries the window next run.
    and not exists (
          select 1 from public.notifications n
          where n.user_id = p.id
            and n.job_fingerprint = j.fingerprint
            and n.channel = 'email'
            and n.status = 'sent'
        )
  order by p.id, j.first_seen_at desc
$$;

revoke all    on function public.match_new_jobs(timestamptz, timestamptz) from public;
grant execute on function public.match_new_jobs(timestamptz, timestamptz) to service_role;

-- ============================================================================
-- Done. Dry preview of what the next run would match (failed attempts no longer
-- suppress; only 'sent' rows do):
--   select count(*) from public.match_new_jobs(
--     coalesce(public.get_worker_state('notify_email'), now() - interval '1 day'),
--     public.db_now()
--   );
-- ============================================================================

-- ============================================================================
-- JobMarket — gate notifications on POSTING recency, not just ingestion recency.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0022_notify_dedup_sent_only.sql.
-- Idempotent (create-or-replace; the signature is unchanged from 0017/0021/0022).
--
-- WHY
--   match_new_jobs decides "new" by first_seen_at — the moment WE first ingested a
--   job. That conflates "new to us" with "new to the world". When we WIDEN sources
--   (e.g. the ATS curated employer list expanding to 27 employers), the first
--   fetch under the new scope first-sees each board's ENTIRE open-roles backlog at
--   once — including evergreen reqs posted years ago — and stamps them all with a
--   fresh first_seen_at = now(). Observed live 2026-06-30: one ATS fetch ingested
--   2,210 jobs in a single hour with posted_date stretching back to 2018-06-19, and
--   the notifier queued them all as "new", flooding a digest with stale postings.
--
--   FIX: also require the POSTING itself to be recent. A job we ingest now but that
--   was posted long ago is a backfill, not something a candidate should get a "new
--   job" alert about. Jobs with a NULL posted_date fall back to the first_seen_at
--   window (those sources give us no date to gate on) — so this never regresses a
--   source that lacks posted_date, it only filters out demonstrably-stale backfill.
--
--   This is a NOTIFICATION-layer filter only. The jobs stay 'active' and keep
--   showing on the site (they are real open roles); we just stop EMAILING about
--   stale ones. That is why the floor lives here and NOT in the ingest gate.
--
--   THRESHOLD: 30 days before the window cutoff. Generous enough that a genuinely
--   recent posting we discover a little late still alerts; tight enough to kill a
--   multi-year backfill. Tune the single `interval` literal below if alerts feel
--   too tight or too loose — it is the only knob.
--
--   EVERYTHING ELSE is byte-for-byte the 0022 definition: the RETURNS TABLE
--   signature (incl. full_name from 0017), the eligibility gate (0021), the
--   status='sent'-only dedup (0022), the keyword tsquery, and the location rule.
--   Only the posted_date floor is added.
--
--   Signature unchanged, so CREATE OR REPLACE is sufficient and the worker's call
--   (match_new_jobs(p_since, p_cutoff)) is untouched — no app-code change. Grants
--   are preserved; re-REVOKE/GRANT anyway for belt-and-suspenders.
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
   -- posting-recency floor: only alert on jobs whose POSTING is recent, not just
   -- newly-ingested. first_seen_at is "when WE first pulled it", so widening sources
   -- backfills years-old open reqs with a fresh first_seen_at — without this they
   -- flood a digest as "new". A NULL posted_date falls back to the first_seen_at
   -- window above (those sources give us no date to gate on).
   and (j.posted_date is null or j.posted_date >= p_cutoff - interval '30 days')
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
    -- longer blocks re-match (migration 0022).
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
-- Done. Dry preview of what the next run would match under the new floor:
--   select count(*) from public.match_new_jobs(
--     coalesce(public.get_worker_state('notify_email'), now() - interval '1 day'),
--     public.db_now()
--   );
-- Compare against the same query before applying to see the stale backfill drop out.
-- ============================================================================

-- ============================================================================
-- JobMarket — gate the notification matcher on the audience verdict (defense in
-- depth for the eligibility tz soft-fallback fix; see 0020 + ARCHITECTURE.md §4b).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0017_notify_fullname.sql.
-- Idempotent (create-or-replace; the signature is unchanged from 0017).
--
-- WHY
--   match_new_jobs() never consulted jobs.audience_verdict — its location rule
--   auto-passes any is_remote='remote' job (see the "OR fully remote" clause). So
--   even with the ingest gate ON, any 'ineligible' row that slipped into the
--   serving set (e.g. the France/Poland-only UTC+1 rows that 0020 now re-judges)
--   could still be EMAILED. This adds the SAME gate the ingest path applies: drop
--   the confident-no, keep 'unknown' (and 'eligible'). One predicate on the jobs
--   join — everything else is byte-for-byte the 0017 definition.
--
--   audience_verdict is NOT NULL DEFAULT 'unknown' with a CHECK in ('eligible',
--   'ineligible','unknown') (migration 0009), so `<> 'ineligible'` is always
--   well-defined (no NULL three-valued-logic surprise) and keeps exactly
--   'eligible' + 'unknown'.
--
--   The RETURNS TABLE signature is unchanged from 0017 (still includes full_name),
--   so CREATE OR REPLACE is sufficient — no drop/recreate, grants are preserved.
--   We re-REVOKE/GRANT anyway for belt-and-suspenders.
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
    -- dedup safety net (never notify the same user about the same job twice)
    and not exists (
          select 1 from public.notifications n
          where n.user_id = p.id
            and n.job_fingerprint = j.fingerprint
            and n.channel = 'email'
        )
  order by p.id, j.first_seen_at desc
$$;

revoke all    on function public.match_new_jobs(timestamptz, timestamptz) from public;
grant execute on function public.match_new_jobs(timestamptz, timestamptz) to service_role;

-- ============================================================================
-- Done. Dry preview of what the next run would match (now excludes 'ineligible'):
--   select count(*) from public.match_new_jobs(
--     coalesce(public.get_worker_state('notify_email'), now() - interval '1 day'),
--     public.db_now()
--   );
-- ============================================================================

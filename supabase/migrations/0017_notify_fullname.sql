-- ============================================================================
-- JobMarket — add full_name to the notification matcher (ARCHITECTURE.md §9).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0007_notify_worker.sql.
--
-- Why: the email digest greets the recipient by first name ("Bonjour Amine,").
-- match_new_jobs() didn't return the name, so the worker had nothing to greet
-- with. This adds profiles.full_name to the result set. Everything else about
-- the matcher is byte-for-byte the migration 0007 definition.
--
-- A RETURNS TABLE signature can't be widened with CREATE OR REPLACE, so we DROP
-- then recreate, and re-REVOKE/GRANT (drop takes the old grants with it). The
-- worker tolerates the column being absent, so applying this is optional — but
-- without it every digest falls back to a name-less "Bonjour,".
-- ============================================================================

drop function if exists public.match_new_jobs(timestamptz, timestamptz);

create function public.match_new_jobs(p_since timestamptz, p_cutoff timestamptz)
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

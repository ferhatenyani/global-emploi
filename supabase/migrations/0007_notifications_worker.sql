-- ============================================================================
-- JobMarket — notification worker plumbing (ARCHITECTURE.md §9).
--
-- Paste this whole file into the Supabase SQL editor and run it once, AFTER
-- 0001_init_jobs.sql and 0002_users_profiles_notifications.sql. Idempotent
-- (create-or-replace everywhere; the table uses "if not exists").
--
-- This is the DB half of the "get emailed when a matching remote job appears"
-- worker. Like the rest of the pipeline, the worker (service_role key, run by
-- src/scripts/notify.ts) touches the DB ONLY through the SECURITY DEFINER RPCs
-- below — it never SELECTs profiles/jobs/notifications directly, so service_role
-- needs no table grants and the matching logic lives next to the data (tsvector
-- + array ops) instead of being pulled over the wire.
--
-- What this adds:
--   * worker_state(key,last_run_at)  — the "last run" memory (§8.3 item 3). One
--                                       row per worker; 'notify_email' is ours.
--   * db_now()                       — the DB clock, so the worker watermarks on
--                                       Postgres time, not the (possibly skewed)
--                                       host clock.
--   * get_worker_state / set_worker_state — read/advance the watermark.
--   * match_new_jobs(since,cutoff)   — THE matcher. Source-agnostic (§9): every
--                                       (profile × new active job) pair where the
--                                       profile's domain keywords hit the job's
--                                       full-text search vector AND the location
--                                       rule passes, minus anything already in
--                                       notifications (the dedup safety net).
--   * log_notifications(rows jsonb)  — bulk-record the digest result (sent/failed),
--                                       deduped by the (user,job,channel) index.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. worker_state — one timestamp row per background worker.
--    Generic (keyed by `key`) so a future WhatsApp worker reuses the same table.
-- ----------------------------------------------------------------------------
create table if not exists public.worker_state (
  key         text primary key,
  last_run_at timestamptz
);

-- worker_state is service-role only (the worker). No RLS policies are added,
-- and RLS is left disabled: no browser role is ever granted access to it.
revoke all on table public.worker_state from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. db_now() — the database's clock.
--    The worker uses this as the upper bound of its candidate window AND as the
--    next watermark, so jobs inserted DURING a run (first_seen_at >= cutoff) are
--    never skipped — they fall into the next run's window.
-- ----------------------------------------------------------------------------
create or replace function public.db_now()
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$ select now() $$;

-- ----------------------------------------------------------------------------
-- 3. get/set the watermark.
--    set_worker_state returns the stored value (avoids a 204/void response over
--    PostgREST and confirms the write).
-- ----------------------------------------------------------------------------
create or replace function public.get_worker_state(p_key text)
returns timestamptz
language sql
stable
security definer
set search_path = public
as $$ select last_run_at from public.worker_state where key = p_key $$;

create or replace function public.set_worker_state(p_key text, p_at timestamptz)
returns timestamptz
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.worker_state (key, last_run_at)
  values (p_key, p_at)
  on conflict (key) do update set last_run_at = excluded.last_run_at;
  return p_at;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. match_new_jobs(since, cutoff) — the matcher (ARCHITECTURE.md §9).
--    Returns one row per (user, new job) pair to notify by email.
--
--    A pair qualifies when ALL hold:
--      * the profile opted into email (notify_email) and has an address;
--      * the job is active and first_seen_at is in [since, cutoff)
--        — "added since the worker last ran" (Decision 3 watermark);
--      * KEYWORD HIT: any of the profile domain's keywords matches the job's
--        full-text `search` vector. Each keyword is run through plainto_tsquery
--        (robust to punctuation like 'ci/cd' and multi-word phrases like
--        'machine learning' — it never throws, unlike hand-built to_tsquery),
--        and they are OR'd. Empty-keyword domains ('Other') match NOTHING, so
--        users with no domain signal are never spammed with every job;
--      * LOCATION RULE: the profile set no preferred_locations (so location is
--        not a filter) OR the job is fully remote OR a preferred location is a
--        substring (ILIKE) of the job's city/country.
--          ^ The "OR fully remote" clause is a deliberate, defensible extension
--            of §9's literal "preferred_locations ILIKE'd against city/country":
--            remote jobs usually carry NULL city/country, so the literal rule
--            would exclude EVERY remote job for any user who set a location —
--            defeating the product's core promise ("emailed when a matching
--            REMOTE job appears"). To follow §9 to the letter, delete the
--            `or j.is_remote = 'remote'` line;
--      * DEDUP: no notifications row already exists for this (user, job, email).
--        This is the safety net that makes the watermark forgiving — even if the
--        window overlaps a previous run, a user is never emailed the same job
--        twice on the same channel.
-- ----------------------------------------------------------------------------
create or replace function public.match_new_jobs(p_since timestamptz, p_cutoff timestamptz)
returns table (
  user_id         uuid,
  email           text,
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

-- ----------------------------------------------------------------------------
-- 5. log_notifications(rows jsonb) — record the outcome of a digest send.
--    `rows` is [{user_id, job_fingerprint, status, error}, ...]. status is
--    'sent' or 'failed'; sent rows get sent_at = now(). ON CONFLICT DO NOTHING
--    leans on notifications_dedup_idx so a re-run (e.g. after a crash between
--    send and log) can't double-insert. Returns the number of rows inserted.
--
--    UPGRADE PATH (retry failed digests): change the conflict clause to
--    `do update set status=excluded.status, error=excluded.error,
--    sent_at=case when excluded.status='sent' then now() else null end`, make
--    match_new_jobs' dedup ignore status='failed', and pull failed rows outside
--    the watermark window. Out of scope for the MVP (web app is source of truth).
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
  insert into public.notifications (user_id, job_fingerprint, channel, status, error, sent_at)
  select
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
  on conflict (user_id, job_fingerprint, channel) do nothing;

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Lock everything to the worker (service_role), like every other RPC.
-- ----------------------------------------------------------------------------
revoke all on function public.db_now()                                   from public;
revoke all on function public.get_worker_state(text)                     from public;
revoke all on function public.set_worker_state(text, timestamptz)        from public;
revoke all on function public.match_new_jobs(timestamptz, timestamptz)   from public;
revoke all on function public.log_notifications(jsonb)                   from public;

grant execute on function public.db_now()                                 to service_role;
grant execute on function public.get_worker_state(text)                   to service_role;
grant execute on function public.set_worker_state(text, timestamptz)      to service_role;
grant execute on function public.match_new_jobs(timestamptz, timestamptz) to service_role;
grant execute on function public.log_notifications(jsonb)                 to service_role;

-- ============================================================================
-- Done. Sanity checks (run with a privileged role):
--   select public.db_now();
--   select public.set_worker_state('notify_email', now() - interval '1 day');
--   select public.get_worker_state('notify_email');
--   -- dry preview of what the next run would match:
--   select count(*) from public.match_new_jobs(
--     coalesce(public.get_worker_state('notify_email'), now() - interval '1 day'),
--     public.db_now()
--   );
-- ============================================================================

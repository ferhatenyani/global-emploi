-- ============================================================================
-- JobMarket — initial schema for the `jobs` table + read/write plumbing.
--
-- Paste this whole file into the Supabase SQL editor and run it once.
-- It is idempotent (safe to run again): every object uses
-- "create ... if not exists" or "create or replace".
--
-- Design notes (read these — they explain the "why"):
--   * The table mirrors `StoredJob` in src/types.ts, with location.* flattened
--     into columns (city/region/country/lat/lng).
--   * There is NO raw_json column on purpose. It is 5–20 KB per row and the UI
--     never reads it, so it would burn the free-tier 500 MB for nothing. raw_json
--     stays in the pipeline's local store. (If you ever truly need it here, add
--     `raw_json jsonb` and include it in upsert_jobs below.)
--   * Enums are enforced with CHECK constraints instead of Postgres enum types,
--     so adding a new source/contract value is a one-line ALTER, not a migration
--     dance. The allowed values mirror the zod enums in src/types.ts exactly.
--   * Writes go through upsert_jobs() / expire_missing_jobs() (called by the
--     pipeline with the service-role key). The browser only ever SELECTs, and
--     RLS limits it to active jobs.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. The jobs table
-- ----------------------------------------------------------------------------
create table if not exists public.jobs (
  -- Identity --------------------------------------------------------------
  fingerprint         text primary key,            -- sha1(source_name:source_external_id)
  source_name         text not null,
  source_external_id  text not null,

  -- Core content ----------------------------------------------------------
  title               text not null,
  company             text,
  city                text,
  region              text,                          -- province / région / state
  country             text,                          -- ISO 3166-1 alpha-2 (FR, CA, GB, DE…)
  lat                 double precision,
  lng                 double precision,
  contract_type       text,
  is_remote           text,                          -- remote | hybrid | on_site
  salary_min          numeric,
  salary_max          numeric,
  salary_currency     text,                          -- ISO 4217 (EUR, CAD, GBP…)
  salary_period       text,                          -- hour | day | week | month | year
  category            text,                          -- source's own occupation/field label
  language            text,                          -- ISO 639-1 (fr, en…)
  posted_date         timestamptz,
  source_url          text,
  description         text,

  -- Lifecycle (managed by the store layer) --------------------------------
  status              text not null default 'active',  -- active | expired
  first_seen_at       timestamptz not null default now(),  -- set once, never overwritten
  last_seen_at        timestamptz not null default now(),  -- bumped on every upsert
  expired_at          timestamptz,                         -- set when expired, else null

  -- Search ----------------------------------------------------------------
  -- Generated column kept in sync automatically. 'simple' config = no language
  -- stemming, which is the safe choice for a mix of French + English listings.
  search tsvector generated always as (
    to_tsvector(
      'simple',
      coalesce(title, '') || ' ' ||
      coalesce(company, '') || ' ' ||
      coalesce(category, '') || ' ' ||
      coalesce(description, '')
    )
  ) stored,

  -- Constraints -----------------------------------------------------------
  unique (source_name, source_external_id),

  constraint jobs_source_name_chk check (source_name in (
    'france_travail', 'adzuna', 'job_bank', 'jobicy', 'himalayas', 'arbeitnow',
    'remotive', 'remoteok', 'ats'
  )),
  constraint jobs_status_chk check (status in ('active', 'expired')),
  constraint jobs_contract_type_chk check (contract_type is null or contract_type in (
    'full_time', 'part_time', 'contract', 'internship', 'temporary', 'other'
  )),
  constraint jobs_is_remote_chk check (is_remote is null or is_remote in (
    'remote', 'hybrid', 'on_site'
  )),
  constraint jobs_salary_period_chk check (salary_period is null or salary_period in (
    'hour', 'day', 'week', 'month', 'year'
  ))
);

-- ----------------------------------------------------------------------------
-- 2. Indexes — these are what keep the UI fast as the table grows.
-- ----------------------------------------------------------------------------

-- The pipeline's expiry query filters by (source_name, status).
create index if not exists jobs_source_status_idx on public.jobs (source_name, status);

-- Almost every UI list is "active jobs, newest first". Partial index keeps it
-- small (expired rows are excluded from the index entirely).
create index if not exists jobs_active_posted_idx
  on public.jobs (posted_date desc nulls last)
  where status = 'active';

-- Common UI facets/filters.
create index if not exists jobs_is_remote_idx on public.jobs (is_remote) where status = 'active';
create index if not exists jobs_country_idx   on public.jobs (country)   where status = 'active';

-- Full-text search.
create index if not exists jobs_search_idx on public.jobs using gin (search);

-- For the nightly prune (delete old expired rows efficiently).
create index if not exists jobs_expired_at_idx on public.jobs (expired_at) where status = 'expired';

-- ----------------------------------------------------------------------------
-- 3. upsert_jobs(jsonb) — bulk insert/update from the pipeline.
--    The pipeline sends a JSON array of jobs; this one call handles the batch.
--    Crucially: first_seen_at is preserved on conflict (it is NOT in the
--    update list), and last_seen_at/status/expired_at are refreshed.
--    Returns the number of rows written.
-- ----------------------------------------------------------------------------
create or replace function public.upsert_jobs(p_jobs jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  insert into public.jobs as j (
    fingerprint, source_name, source_external_id, title, company,
    city, region, country, lat, lng, contract_type, is_remote,
    salary_min, salary_max, salary_currency, salary_period,
    category, language, posted_date, source_url, description,
    status, first_seen_at, last_seen_at, expired_at
  )
  select
    x.fingerprint, x.source_name, x.source_external_id, x.title, x.company,
    x.city, x.region, x.country, x.lat, x.lng, x.contract_type, x.is_remote,
    x.salary_min, x.salary_max, x.salary_currency, x.salary_period,
    x.category, x.language, x.posted_date, x.source_url, x.description,
    'active', now(), now(), null
  from jsonb_to_recordset(p_jobs) as x(
    fingerprint        text,
    source_name        text,
    source_external_id text,
    title              text,
    company            text,
    city               text,
    region             text,
    country            text,
    lat                double precision,
    lng                double precision,
    contract_type      text,
    is_remote          text,
    salary_min         numeric,
    salary_max         numeric,
    salary_currency    text,
    salary_period      text,
    category           text,
    language           text,
    posted_date        timestamptz,
    source_url         text,
    description        text
  )
  on conflict (fingerprint) do update set
    source_external_id = excluded.source_external_id,
    title              = excluded.title,
    company            = excluded.company,
    city               = excluded.city,
    region             = excluded.region,
    country            = excluded.country,
    lat                = excluded.lat,
    lng                = excluded.lng,
    contract_type      = excluded.contract_type,
    is_remote          = excluded.is_remote,
    salary_min         = excluded.salary_min,
    salary_max         = excluded.salary_max,
    salary_currency    = excluded.salary_currency,
    salary_period      = excluded.salary_period,
    category           = excluded.category,
    language           = excluded.language,
    posted_date        = excluded.posted_date,
    source_url         = excluded.source_url,
    description        = excluded.description,
    status             = 'active',
    expired_at         = null,
    last_seen_at       = now();
    -- NOTE: first_seen_at is deliberately absent here, so it keeps its original value.

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. expire_missing_jobs(source, seen_ids[]) — lifecycle.
--    After fetching a source, the pipeline passes the external IDs it just saw.
--    Anything still 'active' for that source but NOT in the list is expired.
--    SAFETY: if the seen list is empty (e.g. the source API failed), this does
--    nothing — so a single failed fetch can never wipe a whole source.
--    Returns the number of rows expired.
-- ----------------------------------------------------------------------------
create or replace function public.expire_missing_jobs(p_source text, p_seen_ids text[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_seen_ids is null or array_length(p_seen_ids, 1) is null then
    return 0;  -- empty fetch => assume failure, change nothing
  end if;

  update public.jobs
     set status = 'expired', expired_at = now()
   where source_name = p_source
     and status = 'active'
     and not (source_external_id = any (p_seen_ids));

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. prune_expired_jobs(days) — housekeeping.
--    Hard-deletes jobs that have been expired longer than `days` (default 30),
--    keeping the table at a steady size on the free tier. Run nightly via the
--    Supabase scheduler / pg_cron, or call it from the pipeline once a day.
--    Returns the number of rows deleted.
-- ----------------------------------------------------------------------------
create or replace function public.prune_expired_jobs(p_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.jobs
   where status = 'expired'
     and expired_at < now() - make_interval(days => p_days);

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Row Level Security.
--    The browser (anon key) may only READ active jobs. It can never write.
--    The pipeline uses the service-role key, which bypasses RLS, so all writes
--    and the functions above keep working.
-- ----------------------------------------------------------------------------
alter table public.jobs enable row level security;

drop policy if exists "public read active jobs" on public.jobs;
create policy "public read active jobs"
  on public.jobs
  for select
  to anon, authenticated
  using (status = 'active');

-- Lock the write/maintenance functions to the service role only (the pipeline).
revoke all on function public.upsert_jobs(jsonb)              from public;
revoke all on function public.expire_missing_jobs(text, text[]) from public;
revoke all on function public.prune_expired_jobs(integer)     from public;
grant execute on function public.upsert_jobs(jsonb)              to service_role;
grant execute on function public.expire_missing_jobs(text, text[]) to service_role;
grant execute on function public.prune_expired_jobs(integer)     to service_role;

-- ============================================================================
-- Done. Quick sanity checks your colleague can run after:
--   select count(*) from public.jobs;
--   select source_name, status, count(*) from public.jobs group by 1, 2;
-- ============================================================================

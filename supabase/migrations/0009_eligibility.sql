-- ============================================================================
-- JobMarket — candidate ELIGIBILITY model.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0008_upsert_jobs_dedupe.sql.
-- Idempotent: columns use "add column if not exists"; functions are drop/create;
-- constraints are drop-if-exists + add; the index is "create … if not exists".
-- Grants are re-applied at the end (the drops remove old ones).
--
-- WHAT THIS ADDS, AND WHY
--   The job's physical `location` (city/region/country) answers "where is the
--   work". It must NOT carry "who may take it" — yet the remote boards state a
--   CANDIDATE restriction ("USA only", "EMEA", "Worldwide") that normalizers used
--   to flatten into location.region/country, destroying its meaning. We now carry
--   that as audience-independent FACTS:
--     elig_worldwide  bool       open to anyone
--     elig_regions    text[]     supra-region tokens (WORLDWIDE/AFRICA/MENA/EMEA/…)
--     elig_countries  text[]     ISO 3166-1 alpha-2 candidate-allowed countries
--     elig_timezones  integer[]  allowed UTC offsets if the source gives them
--     elig_visa       text       not_required | sponsored | required_unknown | null
--     elig_raw        text       original source label(s), for audit + re-mapping
--   …plus a materialized `audience_verdict` (eligible|ineligible|unknown) for the
--   CONFIGURED audience, so the board's "show eligible active jobs" query is a
--   plain indexed column read.
--
-- SINGLE SOURCE OF TRUTH FOR THE VERDICT
--   The verdict is computed in TypeScript at ingest (src/eligibility/evaluate.ts,
--   evaluateEligibility) and written into audience_verdict. THAT TS FUNCTION IS
--   CANONICAL. The SQL function audience_verdict_of() below MIRRORS the same tiny
--   predicate (set intersection + a visa branch) for ONE purpose: recomputing the
--   stored verdict in-place when the served audience changes — WITHOUT re-ingest,
--   because the facts above are already stored. Drift risk is real but bounded:
--   the predicate is ~12 lines and the dictionary (the genuinely large, drifting
--   asset) lives ONLY in TS — SQL never maps labels, it only compares tokens.
--   If the two ever disagree, fix the SQL to match the TS.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Columns
-- ----------------------------------------------------------------------------
alter table public.jobs add column if not exists elig_worldwide   boolean;
alter table public.jobs add column if not exists elig_regions     text[];
alter table public.jobs add column if not exists elig_countries   text[];
alter table public.jobs add column if not exists elig_timezones   integer[];
alter table public.jobs add column if not exists elig_visa        text;
alter table public.jobs add column if not exists elig_raw         text;
-- NOT NULL + default so the partial index predicate is always well-defined and
-- pre-existing rows backfill to 'unknown' (never silently dropped).
alter table public.jobs add column if not exists audience_verdict text not null default 'unknown';

alter table public.jobs drop constraint if exists jobs_elig_visa_chk;
alter table public.jobs add constraint jobs_elig_visa_chk
  check (elig_visa is null or elig_visa in ('not_required', 'sponsored', 'required_unknown'));

alter table public.jobs drop constraint if exists jobs_audience_verdict_chk;
alter table public.jobs add constraint jobs_audience_verdict_chk
  check (audience_verdict in ('eligible', 'ineligible', 'unknown'));

-- The board lists ACTIVE jobs the audience can actually take (eligible + unknown,
-- newest first) — i.e. everything that is NOT a confident 'ineligible'. Partial
-- index keeps it small and matches that exact predicate.
create index if not exists jobs_audience_active_idx
  on public.jobs (posted_date desc nulls last)
  where status = 'active' and audience_verdict <> 'ineligible';

-- ----------------------------------------------------------------------------
-- 2. audience_verdict_of(...) — SQL mirror of evaluateEligibility (TS canonical).
--    Pure/immutable: maps already-normalized facts + an audience to a verdict.
--    Used by recompute_audience_verdict() below. Never maps labels.
-- ----------------------------------------------------------------------------
create or replace function public.audience_verdict_of(
  p_worldwide      boolean,
  p_regions        text[],
  p_countries      text[],
  p_timezones      integer[],
  p_is_remote      text,
  p_visa           text,
  p_aud_countries  text[],
  p_aud_regions    text[]
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  loc_open boolean;
begin
  -- Visa sponsorship overrides the candidate-location lock (the relocation route):
  -- a 'sponsored' job is eligible for any audience. Mirror of evaluate.ts; kept
  -- ABOVE the location check on purpose.
  if p_visa = 'sponsored' then
    return 'eligible';
  end if;

  -- locationOpen: worldwide OR shared region OR shared country OR (soft) the
  -- audience timezone (UTC+1, Algeria) is allowed. `&&` is array overlap.
  loc_open :=
    coalesce(p_worldwide, false)
    or (coalesce(p_regions,   '{}'::text[]) && coalesce(p_aud_regions,   '{}'::text[]))
    or (coalesce(p_countries, '{}'::text[]) && coalesce(p_aud_countries, '{}'::text[]))
    or (p_timezones is not null and 1 = any (p_timezones));

  if loc_open then
    -- `is distinct from` matches JS `!==` on NULL (null is-distinct-from 'x' = true).
    if p_is_remote is distinct from 'on_site' and p_visa is distinct from 'required_unknown' then
      return 'eligible';
    end if;
    if p_visa = 'not_required' then
      return 'eligible';
    end if;
    return 'unknown';
  end if;

  -- Closed: a stated-but-disjoint region/country signal is a confident "no";
  -- no signal at all is "unknown".
  if coalesce(array_length(p_regions, 1), 0) > 0
     or coalesce(array_length(p_countries, 1), 0) > 0 then
    return 'ineligible';
  end if;
  return 'unknown';
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. upsert_jobs(jsonb) — extend 0008 with the eligibility columns + verdict.
--    Unchanged from 0008: distinct-on(fingerprint) batch dedupe (SQLSTATE 21000),
--    first_seen_at preserved, the xmax=0 {inserted,updated} split, jsonb signature.
--    audience_verdict is taken straight from the payload (TS computed it).
-- ----------------------------------------------------------------------------
drop function if exists public.upsert_jobs(jsonb);

create function public.upsert_jobs(p_jobs jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer;
  v_updated  integer;
begin
  with incoming as (
    -- One row per fingerprint within this batch (see 0008: SQLSTATE 21000).
    select distinct on (x.fingerprint)
      x.fingerprint, x.source_name, x.source_external_id, x.title, x.company,
      x.city, x.region, x.country, x.lat, x.lng, x.contract_type, x.is_remote,
      x.salary_min, x.salary_max, x.salary_currency, x.salary_period,
      x.category, x.language, x.posted_date, x.source_url, x.description,
      x.elig_worldwide, x.elig_regions, x.elig_countries, x.elig_timezones,
      x.elig_visa, x.elig_raw, x.audience_verdict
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
      description        text,
      elig_worldwide     boolean,
      elig_regions       text[],
      elig_countries     text[],
      elig_timezones     numeric[],
      elig_visa          text,
      elig_raw           text,
      audience_verdict   text
    )
    order by x.fingerprint
  ),
  upserted as (
    insert into public.jobs as j (
      fingerprint, source_name, source_external_id, title, company,
      city, region, country, lat, lng, contract_type, is_remote,
      salary_min, salary_max, salary_currency, salary_period,
      category, language, posted_date, source_url, description,
      elig_worldwide, elig_regions, elig_countries, elig_timezones,
      elig_visa, elig_raw, audience_verdict,
      status, first_seen_at, last_seen_at, expired_at
    )
    select
      i.fingerprint, i.source_name, i.source_external_id, i.title, i.company,
      i.city, i.region, i.country, i.lat, i.lng, i.contract_type, i.is_remote,
      i.salary_min, i.salary_max, i.salary_currency, i.salary_period,
      i.category, i.language, i.posted_date, i.source_url, i.description,
      i.elig_worldwide, i.elig_regions, i.elig_countries, i.elig_timezones,
      i.elig_visa, i.elig_raw, coalesce(i.audience_verdict, 'unknown'),
      'active', now(), now(), null
    from incoming i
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
      elig_worldwide     = excluded.elig_worldwide,
      elig_regions       = excluded.elig_regions,
      elig_countries     = excluded.elig_countries,
      elig_timezones     = excluded.elig_timezones,
      elig_visa          = excluded.elig_visa,
      elig_raw           = excluded.elig_raw,
      audience_verdict   = excluded.audience_verdict,
      status             = 'active',
      expired_at         = null,
      last_seen_at       = now()
      -- first_seen_at deliberately absent => keeps its original value.
    returning (xmax = 0) as inserted
  )
  select
    count(*) filter (where inserted),
    count(*) filter (where not inserted)
  into v_inserted, v_updated
  from upserted;

  return jsonb_build_object(
    'inserted', coalesce(v_inserted, 0),
    'updated',  coalesce(v_updated, 0)
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. recompute_audience_verdict(countries[], regions[]) — re-derive the stored
--    verdict for a (new) audience from the already-stored facts. This is what
--    makes "audience as config" true WITHOUT re-ingesting sources. Returns the
--    number of rows whose verdict actually changed.
-- ----------------------------------------------------------------------------
create or replace function public.recompute_audience_verdict(p_countries text[], p_regions text[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  update public.jobs j
     set audience_verdict = public.audience_verdict_of(
           j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
           j.is_remote, j.elig_visa, p_countries, p_regions)
   where j.audience_verdict is distinct from public.audience_verdict_of(
           j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
           j.is_remote, j.elig_visa, p_countries, p_regions);

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. prune_ineligible_jobs(apply) — optional one-shot cleanup of confirmed
--    ineligible rows. DRY-RUN by default: with p_apply=false it returns the count
--    that WOULD be deleted and changes nothing. Pass true to actually delete.
--    Idempotent; service-role only. (Passive path: the staleness sweep also drains
--    these once the ingest gate stops refreshing them — see ARCHITECTURE.md.)
-- ----------------------------------------------------------------------------
create or replace function public.prune_ineligible_jobs(p_apply boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_apply then
    delete from public.jobs where audience_verdict = 'ineligible';
    get diagnostics n = row_count;
  else
    select count(*) into n from public.jobs where audience_verdict = 'ineligible';
  end if;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Lock down — same model as every other write/maintenance RPC: service-role
--    only. audience_verdict_of is a pure helper but kept off `public` for tidiness
--    (the SECURITY DEFINER callers above run as owner, so they can still use it).
-- ----------------------------------------------------------------------------
revoke all on function public.upsert_jobs(jsonb)                               from public;
revoke all on function public.audience_verdict_of(boolean, text[], text[], integer[], text, text, text[], text[]) from public;
revoke all on function public.recompute_audience_verdict(text[], text[])       from public;
revoke all on function public.prune_ineligible_jobs(boolean)                   from public;
grant execute on function public.upsert_jobs(jsonb)                            to service_role;
grant execute on function public.recompute_audience_verdict(text[], text[])    to service_role;
grant execute on function public.prune_ineligible_jobs(boolean)                to service_role;

-- ============================================================================
-- Done. Sanity checks:
--   -- upsert still answers the split, now carrying eligibility:
--   select public.upsert_jobs($$[
--     {"fingerprint":"elig-test","source_name":"himalayas","source_external_id":"x",
--      "title":"A","is_remote":"remote","elig_worldwide":false,
--      "elig_regions":["MENA"],"elig_countries":["DZ"],"elig_timezones":[1],
--      "elig_visa":"not_required","elig_raw":"Algeria","audience_verdict":"eligible"}
--   ]$$::jsonb);                                  -- {"inserted":1,"updated":0}
--   select audience_verdict from public.jobs where fingerprint='elig-test';   -- eligible
--   delete from public.jobs where fingerprint='elig-test';
--
--   -- predicate mirror spot-check (Maghreb audience):
--   select public.audience_verdict_of(false, '{}', '{US}', null, 'remote',
--     'not_required', '{DZ,MA,TN,LY,MR}', '{WORLDWIDE,AFRICA,MENA,EMEA}');     -- ineligible
--
--   -- serving-set size + a DRY-RUN of the purge:
--   select audience_verdict, count(*) from public.jobs where status='active' group by 1;
--   select public.prune_ineligible_jobs(false);   -- count only, deletes nothing
-- ============================================================================

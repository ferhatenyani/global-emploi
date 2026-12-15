-- ============================================================================
-- JobMarket — make upsert_jobs() tolerate duplicate fingerprints in one batch.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0004_upsert_jobs_split.sql.
-- Idempotent (drop + create). Signature is unchanged (jsonb -> jsonb), so the
-- pipeline's SupabaseJobStore needs no change.
--
-- THE BUG THIS FIXES (observed 2026-06-26 on the himalayas source):
--   upsert_jobs failed with SQLSTATE 21000 —
--     "ON CONFLICT DO UPDATE command cannot affect row a second time"
--   Postgres refuses to let one INSERT ... ON CONFLICT touch the same target
--   row twice. It happens when the SAME fingerprint appears more than once in a
--   single batch. Windowed/paginated sources cause this: Himalayas pages by
--   offset over ~8 minutes, and as the board shifts during the crawl the same
--   posting resurfaces on a later page — duplicate external_id => duplicate
--   fingerprint in the array. One duplicate rejects the ENTIRE batch, so the
--   source silently writes 0 rows while the run still looks "ok".
--
-- THE FIX:
--   Collapse the incoming rows to one per fingerprint BEFORE inserting, via
--   `distinct on (fingerprint)`. The duplicates are the same posting, so which
--   copy survives is immaterial. Everything else is identical to 0004 (same
--   columns, same conflict handling, first_seen_at still preserved, same
--   xmax=0 inserted/updated split).
-- ============================================================================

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
    -- One row per fingerprint within this batch (see header: SQLSTATE 21000).
    select distinct on (x.fingerprint)
      x.fingerprint, x.source_name, x.source_external_id, x.title, x.company,
      x.city, x.region, x.country, x.lat, x.lng, x.contract_type, x.is_remote,
      x.salary_min, x.salary_max, x.salary_currency, x.salary_period,
      x.category, x.language, x.posted_date, x.source_url, x.description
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
    order by x.fingerprint
  ),
  upserted as (
    insert into public.jobs as j (
      fingerprint, source_name, source_external_id, title, company,
      city, region, country, lat, lng, contract_type, is_remote,
      salary_min, salary_max, salary_currency, salary_period,
      category, language, posted_date, source_url, description,
      status, first_seen_at, last_seen_at, expired_at
    )
    select
      i.fingerprint, i.source_name, i.source_external_id, i.title, i.company,
      i.city, i.region, i.country, i.lat, i.lng, i.contract_type, i.is_remote,
      i.salary_min, i.salary_max, i.salary_currency, i.salary_period,
      i.category, i.language, i.posted_date, i.source_url, i.description,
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

-- Re-apply the same lock-down as 0001/0004 (the drop removed the old grants).
revoke all on function public.upsert_jobs(jsonb) from public;
grant execute on function public.upsert_jobs(jsonb) to service_role;

-- ============================================================================
-- Done. Sanity checks:
--   -- still answers the jsonb split:
--   select public.upsert_jobs('[]'::jsonb);   -- {"inserted":0,"updated":0}
--
--   -- duplicate fingerprint in one batch no longer errors (counts as 1 insert):
--   select public.upsert_jobs($$[
--     {"fingerprint":"dedupe-test","source_name":"himalayas","source_external_id":"x","title":"A"},
--     {"fingerprint":"dedupe-test","source_name":"himalayas","source_external_id":"x","title":"A"}
--   ]$$::jsonb);                                -- {"inserted":1,"updated":0}
--   delete from public.jobs where fingerprint = 'dedupe-test';
-- ============================================================================

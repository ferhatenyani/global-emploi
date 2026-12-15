-- ============================================================================
-- JobMarket — upsert_jobs() returns an inserted/updated split.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0001_init_jobs.sql.
-- Idempotent (drop + create).
--
-- Why this exists:
--   0001's upsert_jobs() returned a single combined row count. The pipeline's
--   JobStore contract (src/store/JobStore.ts) reports "+N new, ~M updated", and
--   LocalJsonJobStore distinguishes the two. To keep SupabaseJobStore behaviourally
--   identical WITHOUT giving the pipeline direct table SELECT (it talks to the DB
--   only through these SECURITY DEFINER RPCs), the function now returns the split
--   itself as jsonb: {"inserted": X, "updated": Y}.
--
--   The split is derived with the standard ON CONFLICT idiom `xmax = 0`: a freshly
--   inserted row has xmax = 0, an updated (conflicting) row has a non-zero xmax.
--   Reliable for this single-writer pipeline.
--
-- The body is otherwise identical to 0001's upsert_jobs (same columns, same
-- conflict handling, first_seen_at still preserved).
-- ============================================================================

-- Return type changes (integer -> jsonb), so the old signature must be dropped.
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
  with upserted as (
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

-- Re-apply the same lock-down as 0001 (the drop removed the old grants).
revoke all on function public.upsert_jobs(jsonb) from public;
grant execute on function public.upsert_jobs(jsonb) to service_role;

-- ============================================================================
-- Done. Sanity check (should return a jsonb object, e.g. {"inserted":0,"updated":0}):
--   select public.upsert_jobs('[]'::jsonb);
-- ============================================================================

-- ============================================================================
-- JobMarket — make the TIMEZONE band a SOFT FALLBACK, gated on the absence of an
-- explicit geographic lock (mirror of the src/eligibility/evaluate.ts fix).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0011_audience_timezones.sql.
-- Idempotent: the function is drop/create; grants are re-applied at the end.
--
-- WHY
--   0009/0011's loc_open OR'd four "open" signals at the SAME level:
--     worldwide / region-overlap / country-overlap / timezone-overlap.
--   The timezone overlap was meant to be a SOFT hint, but as a co-equal OR a job
--   that explicitly names a DISJOINT candidate country still passed whenever its
--   timezone overlapped the audience band. Concrete failure: Himalayas
--   "France only" / "Poland only" remote jobs — FR/PL are UTC+1, inside the
--   Maghreb band [0,1,2,3], so countries={FR} (disjoint from DZ/MA/TN/LY/MR) was
--   overridden by the tz overlap → verdict 'eligible'. Those out-of-scope rows
--   were then written to the serving set AND emailed by the notifier.
--
--   Fix: an explicit geo lock (a stated region or country) is AUTHORITATIVE; the
--   timezone term is consulted ONLY when the job names no such lock. So a
--   stated-but-disjoint country/region now stays closed (→ ineligible), while
--   tz-only jobs and audience-country/region jobs are UNCHANGED.
--
--   The SIGNATURE of audience_verdict_of() is unchanged (still the 9-arg form from
--   0011); only the loc_open expression changes. recompute_audience_verdict() and
--   upsert_jobs() are untouched (upsert_jobs stores the TS-computed verdict).
--
-- TS IS CANONICAL. This must match src/eligibility/evaluate.ts exactly:
--   const hasGeoLock = e.regions.length > 0 || e.countries.length > 0;
--   const geoOpen = e.worldwide || regions∩aud.regions || countries∩aud.countries;
--   const tzOpen  = e.timezones != null && timezones∩aud.timezones;
--   const locationOpen = geoOpen || (!hasGeoLock && tzOpen);
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. audience_verdict_of(...) — same 9-arg signature as 0011; loc_open now gates
--    the timezone term on the ABSENCE of any region/country lock.
--    Drop the existing definition first (the signature is unchanged, so this is
--    a clean replace; drop-then-create keeps it symmetric with 0011).
-- ----------------------------------------------------------------------------
drop function if exists public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[]);

create function public.audience_verdict_of(
  p_worldwide      boolean,
  p_regions        text[],
  p_countries      text[],
  p_timezones      integer[],
  p_is_remote      text,
  p_visa           text,
  p_aud_countries  text[],
  p_aud_regions    text[],
  p_aud_timezones  integer[]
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

  -- locationOpen: worldwide OR shared region OR shared country are HARD signals.
  -- The timezone overlap is a SOFT FALLBACK — consulted ONLY when the job states
  -- NO explicit geo lock (no regions AND no countries). `&&` is array overlap; the
  -- `is not null` guard mirrors TS `e.timezones != null`. Without the geo-lock gate
  -- a UTC+1 France-only job would be re-admitted by the band purely on tz overlap.
  loc_open :=
    coalesce(p_worldwide, false)
    or (coalesce(p_regions,   '{}'::text[]) && coalesce(p_aud_regions,   '{}'::text[]))
    or (coalesce(p_countries, '{}'::text[]) && coalesce(p_aud_countries, '{}'::text[]))
    or (
      coalesce(array_length(p_regions, 1), 0) = 0
      and coalesce(array_length(p_countries, 1), 0) = 0
      and p_timezones is not null
      and (p_timezones && coalesce(p_aud_timezones, '{}'::integer[]))
    );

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
-- 2. Lock down — same model as 0009/0011: audience_verdict_of is a pure helper
--    kept off `public` (its SECURITY DEFINER callers run as owner). recompute /
--    prune RPCs keep their existing grants (their signatures are unchanged).
-- ----------------------------------------------------------------------------
revoke all on function public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[]) from public;

-- ============================================================================
-- Done. After applying, RECOMPUTE the stored verdicts so rows already written as
-- 'eligible' under the old co-equal-OR rule are re-judged (the France/Poland-only
-- UTC+1 rows flip to 'ineligible'). REQUIRED post-deploy. Use the audience that
-- matches src/config.ts EXACTLY — note NO 'WORLDWIDE' region token (config removed
-- it; the example in 0011's trailing comment is stale on this):
--
--   select public.recompute_audience_verdict(
--     '{DZ,MA,TN,LY,MR}', '{AFRICA,MENA,EMEA}', '{0,1,2,3}');
--
-- OPTIONAL physical purge of the now-confirmed-ineligible rows (dry-run first):
--   select public.prune_ineligible_jobs(false);   -- count only, deletes nothing
--   select public.prune_ineligible_jobs(true);    -- actually delete
--
-- Predicate mirror spot-checks (the three cases that pin the behaviour change):
--   -- explicit FR lock + overlapping tz (+1) => geo lock authoritative => ineligible:
--   select public.audience_verdict_of(false, '{}', '{FR}', '{1}', 'remote',
--     'not_required', '{DZ,MA,TN,LY,MR}', '{AFRICA,MENA,EMEA}', '{0,1,2,3}');  -- ineligible
--   -- tz-only job (no geo lock), overlapping tz (+2) => soft fallback still fires => eligible:
--   select public.audience_verdict_of(false, '{}', '{}', '{2}', 'remote',
--     'not_required', '{DZ,MA,TN,LY,MR}', '{AFRICA,MENA,EMEA}', '{0,1,2,3}');  -- eligible
--   -- audience-country job (DZ) => hard country overlap => eligible (unchanged):
--   select public.audience_verdict_of(false, '{}', '{DZ}', null, 'remote',
--     'not_required', '{DZ,MA,TN,LY,MR}', '{AFRICA,MENA,EMEA}', '{0,1,2,3}');  -- eligible
-- ============================================================================

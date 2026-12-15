-- ============================================================================
-- JobMarket — make the audience TIMEZONE band a parameter, not a hardcoded UTC+1.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0009_eligibility.sql.
-- Idempotent: functions are drop/create; grants are re-applied at the end.
--
-- WHY
--   0009's SQL mirror of evaluateEligibility hardcoded the timezone soft-signal as
--   `1 = any(p_timezones)` (UTC+1, Algeria), with NO way for the recompute RPC to
--   pass a different band. The TS side hardcoded the same `1` constant. The
--   decision (ARCHITECTURE.md §4b) is to accept the UTC offset BAND [0, 1, 2, 3]
--   (Maghreb spans +0..+2; +3 is the overlap-tolerance edge) and to make it
--   CONFIG, so a different market is a config change, not a code/SQL edit.
--
--   This changes the SIGNATURES of audience_verdict_of() (+1 param) and
--   recompute_audience_verdict() (+1 param), so each old signature is dropped and
--   recreated. upsert_jobs() does NOT call audience_verdict_of (it stores the
--   TS-computed verdict from its payload), so it is intentionally untouched.
--
-- TS IS CANONICAL. This must match src/eligibility/evaluate.ts exactly:
--   locationOpen includes `e.timezones != null && intersects(e.timezones,
--   audience.timezones)` — i.e. array OVERLAP (`&&`), null timezones => no signal.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. audience_verdict_of(...) — now takes p_aud_timezones integer[] and uses
--    array overlap (`p_timezones && p_aud_timezones`) for the soft signal,
--    replacing the hardcoded `1 = any(p_timezones)`.
--    Drop the old 8-arg signature first (adding a param creates an overload).
-- ----------------------------------------------------------------------------
drop function if exists public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[]);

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

  -- locationOpen: worldwide OR shared region OR shared country OR (soft) the job's
  -- allowed UTC offsets overlap the audience band. `&&` is array overlap; the
  -- `is not null` guard mirrors TS `e.timezones != null` so a job with no timezone
  -- signal never contributes here.
  loc_open :=
    coalesce(p_worldwide, false)
    or (coalesce(p_regions,   '{}'::text[]) && coalesce(p_aud_regions,   '{}'::text[]))
    or (coalesce(p_countries, '{}'::text[]) && coalesce(p_aud_countries, '{}'::text[]))
    or (p_timezones is not null and (p_timezones && coalesce(p_aud_timezones, '{}'::integer[])));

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
-- 2. recompute_audience_verdict(countries[], regions[], timezones[]) — re-derive
--    the stored verdict for a (new) audience from the already-stored facts,
--    now threading the timezone band through to audience_verdict_of.
--    Drop the old 2-arg signature first.
-- ----------------------------------------------------------------------------
drop function if exists public.recompute_audience_verdict(text[], text[]);

create function public.recompute_audience_verdict(
  p_countries text[],
  p_regions   text[],
  p_timezones integer[]
)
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
           j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones)
   where j.audience_verdict is distinct from public.audience_verdict_of(
           j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
           j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones);

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Lock down — same model as 0009: service-role only. audience_verdict_of is a
--    pure helper kept off `public` (its SECURITY DEFINER caller runs as owner).
-- ----------------------------------------------------------------------------
revoke all on function public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[]) from public;
revoke all on function public.recompute_audience_verdict(text[], text[], integer[]) from public;
grant execute on function public.recompute_audience_verdict(text[], text[], integer[]) to service_role;

-- ============================================================================
-- Done. After applying, RECOMPUTE the stored verdicts for the configured audience
-- (default Maghreb + the [0,1,2,3] band):
--   select public.recompute_audience_verdict(
--     '{DZ,MA,TN,LY,MR}', '{WORLDWIDE,AFRICA,MENA,EMEA}', '{0,1,2,3}');
--
-- Predicate mirror spot-checks:
--   -- UTC+2 job, Maghreb band => location-open via timezone overlap => eligible:
--   select public.audience_verdict_of(false, '{}', '{}', '{2}', 'remote',
--     'not_required', '{DZ,MA,TN,LY,MR}', '{WORLDWIDE,AFRICA,MENA,EMEA}', '{0,1,2,3}');  -- eligible
--   -- UTC+5 job, same band => no overlap, no other signal => unknown:
--   select public.audience_verdict_of(false, '{}', '{}', '{5}', 'remote',
--     'not_required', '{DZ,MA,TN,LY,MR}', '{WORLDWIDE,AFRICA,MENA,EMEA}', '{0,1,2,3}');  -- unknown
-- ============================================================================

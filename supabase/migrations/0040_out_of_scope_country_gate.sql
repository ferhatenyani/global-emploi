-- ============================================================================
-- JobMarket — §4e: bound UNCLAIMED listings to the countries we actually serve.
--
-- Mirror of the src/eligibility/evaluate.ts change. Paste into the Supabase SQL
-- editor and run once, AFTER 0038_sponsor_gate_guard_hardening.sql.
-- Idempotent: functions are drop/create; grants are re-applied at the end.
--
-- ⚠ READ "ORDER OF OPERATIONS" AT THE BOTTOM BEFORE RUNNING THE RECOMPUTE.
--
-- WHY
--   0037 bounded the visa-sponsored RELOCATION route by the job's own country.
--   That gate reads jobs.country on ONE branch — visa='sponsored' AND NOT remote
--   — so every other route ignored the column entirely. A listing that said
--   NOTHING about who may take it scored 'unknown', and RLS serves
--   status='active' AND audience_verdict <> 'ineligible', so 'unknown' is SERVED.
--
--   Audited 2026-08-19 over a live 6-source corpus (9,247 jobs, 2,571 served):
--     served rows physically in the US        761   29.6% of the served set
--       └ from `ats`                          751   ...all of which ALREADY had
--                                                   country='US' stored on them
--       └ from `remoteok`                      10
--     served rows whose verdict was 'unknown'  1,364  53.0% of the served set
--   The country was sitting on the row, resolved by the 0037 gazetteer, and
--   nothing read it.
--
-- THE RULE (TS canonical — src/eligibility/evaluate.ts)
--   At each point the predicate was about to answer 'unknown', ask one more
--   question: do we serve the country this job sits in?
--
--     if verdict would be 'unknown'
--        AND p_country_gate
--        AND p_is_remote is distinct from 'remote'    -- must require PRESENCE
--        AND job_country is not null
--     then  job_country = any(p_serve_countries) ? 'unknown' : 'ineligible'
--
--   TWO GUARDS, and both matter:
--
--   1. It fires only on the 'unknown' EXITS — the verdicts we were about to hand
--      back as "we cannot tell". Any row the rule can actually answer returned
--      'eligible'/'ineligible' already, so the gate only sharpens a NON-answer;
--      it can never overturn an answer. The 74 live EMEA-asserted remote roles at
--      US employers return 'eligible' above and are untouched.
--
--   2. It fires only where the candidate must BE there (the same
--      `is_remote <> 'remote'` guard 0037 uses). A remote role is worked from
--      where the candidate already lives, so its location label is the EMPLOYER's
--      address and says nothing about who may take it. Judging "Remote / New
--      York, NY" by 'US' is precisely the category error 0037/0038 exist to
--      prevent.
--
--   A remote listing that genuinely restricts RESIDENCY ("Remote - US") states
--   that on the CANDIDATE axis instead: buildAtsEligibility reads it off the
--   label into elig_countries, where the ordinary geo-lock rule closes it. That
--   is a pipeline-side change and needs no SQL — but it is why the US count falls
--   further than this migration alone would move it (see MEASURED below).
--
--   NULL country stays 'unknown'. Absence of a location is not evidence of being
--   out of scope, and it is recoverable by a gazetteer fix + recompute — which a
--   row dropped by the ingest gate is NOT (ARCHITECTURE.md §4b, one-way lean).
--
-- MEASURED (pipeline, same corpus, after BOTH halves)
--   served      2,571 -> 1,338
--   US served     761 ->   190   (-75%)
--   The 190 residual are all remote roles whose label is a bare office address
--   ("New York, NY", "San Francisco, California") — deliberately kept, per guard 2.
--
-- TS IS CANONICAL. If this file and evaluate.ts ever disagree, fix THIS file.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. unknown_unless_out_of_scope(...) — the gate itself, factored out so the TWO
--    'unknown' exits in audience_verdict_of cannot drift apart. The TS side has
--    the same single helper for the same reason. Takes an ALREADY-NORMALISED
--    country so there is exactly one trim rule in this file.
-- ----------------------------------------------------------------------------
create or replace function public.unknown_unless_out_of_scope(
  p_job_country     text,      -- already upper()/btrim()ed, or NULL
  p_is_remote       text,
  p_serve_countries text[],
  p_country_gate    boolean
)
returns text
language plpgsql
immutable
set search_path = public
as $$
begin
  -- Only an EXPLICIT false disables the gate, matching the TS
  -- `audience.countryGate === false`: a caller that omitted the argument must
  -- fail SAFE (gate on), not fail open.
  if p_country_gate is not null and p_country_gate = false then
    return 'unknown';
  end if;

  -- Guard 2: a remote role is worked from where the candidate already lives, so
  -- the employer's country must not judge it (the 0037/0038 category error).
  if p_is_remote is not distinct from 'remote' then
    return 'unknown';
  end if;

  -- Absence of a location is not evidence of being out of scope.
  if p_job_country is null then
    return 'unknown';
  end if;

  -- An empty serve list would read as "no country qualifies" and condemn every
  -- unclaimed row. Same stance as recompute_audience_verdict's 22023 guard: a
  -- parameter whose bad value destroys a whole route must RAISE, not degrade.
  if p_serve_countries is null or coalesce(array_length(p_serve_countries, 1), 0) = 0 then
    raise exception using
      errcode = '22023',
      message = 'unknown_unless_out_of_scope: p_serve_countries must list at least one ISO-2 country',
      hint    = 'An empty serve list marks EVERY unclaimed listing ineligible. Pass e.g. ''{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}'', or pass p_country_gate => false to disable the gate deliberately.';
  end if;

  return case
           when p_job_country = any (p_serve_countries) then 'unknown'
           else 'ineligible'
         end;
end;
$$;

-- ----------------------------------------------------------------------------
-- 2. audience_verdict_of(...) — 14 args now: the 12 from 0037/0038 plus the
--    serve list and the gate flag. Everything above the 'unknown' exits is
--    byte-identical to 0038.
--
--    The 12-arg form is dropped rather than kept as an overload, for the reason
--    0037 dropped the 9-arg one: a surviving old signature answers with the
--    PRE-GATE rule, and the next caller silently gets it.
-- ----------------------------------------------------------------------------
drop function if exists public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean);
drop function if exists public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[],
  text, text[], boolean);
-- ...and the NEW signatures too, so re-running this file is genuinely idempotent.
drop function if exists public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean, text[], boolean);
drop function if exists public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[],
  text, text[], boolean, text[], boolean);

create function public.audience_verdict_of(
  p_worldwide                boolean,
  p_regions                  text[],
  p_countries                text[],
  p_timezones                integer[],
  p_is_remote                text,
  p_visa                     text,
  p_aud_countries            text[],
  p_aud_regions              text[],
  p_aud_timezones            integer[],
  p_job_country              text,
  p_sponsor_countries        text[],
  p_allow_unresolved_sponsor boolean,
  p_serve_countries          text[],
  p_country_gate             boolean
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  loc_open    boolean;
  job_country text;
  -- The exact code points TS `.trim()` strips (ECMA-262 WhiteSpace +
  -- LineTerminator) — copied VERBATIM from 0038. btrim() defaults to SPACES
  -- ONLY, so a bare btrim() would leave a TAB-prefixed country intact here while
  -- TS read it as NULL. Widen this if you ever widen what .trim() covers there.
  ws constant text :=
       E'\u0009\u000A\u000B\u000C\u000D\u0020'                          -- TAB LF VT FF CR SP
    || E'\u00A0\u1680'                                                  -- NBSP, OGHAM SPACE MARK
    || E'\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A'  -- EN/EM/THIN/HAIR quad
    || E'\u2028\u2029\u202F\u205F\u3000\uFEFF';                          -- LS PS NNBSP MMSP IDSP ZWNBSP
begin
  -- Normalised ONCE, up front, so the §4d branch and the §4e helper cannot
  -- disagree about what counts as blank.
  job_country := nullif(upper(btrim(coalesce(p_job_country, ''), ws)), '');

  -- ---- §4d relocation route: UNCHANGED from 0037/0038 ----------------------
  if p_visa = 'sponsored' and p_is_remote is distinct from 'remote' then
    if job_country is null then
      return case
               when coalesce(p_allow_unresolved_sponsor, false) then 'unknown'
               else 'ineligible'
             end;
    end if;
    return case
             when job_country = any (coalesce(p_sponsor_countries, '{}'::text[]))
               then 'eligible'
             else 'ineligible'
           end;
  end if;

  -- ---- 0020 location logic: UNCHANGED --------------------------------------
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
    if p_is_remote is distinct from 'on_site' and p_visa is distinct from 'required_unknown' then
      return 'eligible';
    end if;
    if p_visa = 'not_required' then
      return 'eligible';
    end if;
    -- 'unknown' EXIT #1 — on-site (or required_unknown) with an unclear visa.
    return public.unknown_unless_out_of_scope(
             job_country, p_is_remote, p_serve_countries, p_country_gate);
  end if;

  if coalesce(array_length(p_regions, 1), 0) > 0
     or coalesce(array_length(p_countries, 1), 0) > 0 then
    return 'ineligible';
  end if;
  -- 'unknown' EXIT #2 — the listing claimed nothing at all. This is the exit the
  -- 2026-08-19 audit found 1,364 served rows sitting in.
  return public.unknown_unless_out_of_scope(
           job_country, p_is_remote, p_serve_countries, p_country_gate);
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. recompute_audience_verdict(...) — same contract as 0037, two more knobs.
--    Keeps 0037's empty-sponsor-list guard verbatim.
-- ----------------------------------------------------------------------------
create function public.recompute_audience_verdict(
  p_countries                text[],
  p_regions                  text[],
  p_timezones                integer[],
  p_sponsor_countries        text[],
  p_allow_unresolved_sponsor boolean default false,
  p_serve_countries          text[] default null,
  p_country_gate             boolean default true
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_sponsor_countries is null or coalesce(array_length(p_sponsor_countries, 1), 0) = 0 then
    raise exception using
      errcode = '22023',
      message = 'recompute_audience_verdict: p_sponsor_countries must list at least one ISO-2 country',
      hint    = 'An empty destination list marks EVERY visa-sponsored job ineligible. Pass e.g. ''{CA,FR,IT,BE,AU,ES}''.';
  end if;

  -- Same guard for the §4e serve list, checked HERE as well as in the helper so a
  -- bad recompute fails before it touches a single row rather than part-way in.
  if coalesce(p_country_gate, true)
     and (p_serve_countries is null or coalesce(array_length(p_serve_countries, 1), 0) = 0) then
    raise exception using
      errcode = '22023',
      message = 'recompute_audience_verdict: p_serve_countries must list at least one ISO-2 country when p_country_gate is on',
      hint    = 'An empty serve list marks EVERY unclaimed listing ineligible. Pass countries ∪ sponsorCountries, e.g. ''{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}'', or pass p_country_gate => false.';
  end if;

  update public.jobs j
     set audience_verdict = public.audience_verdict_of(
           j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
           j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones,
           j.country, p_sponsor_countries, p_allow_unresolved_sponsor,
           p_serve_countries, p_country_gate)
   where j.audience_verdict is distinct from public.audience_verdict_of(
           j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
           j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones,
           j.country, p_sponsor_countries, p_allow_unresolved_sponsor,
           p_serve_countries, p_country_gate);

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. eligibility_census(...) — READ-ONLY rollout preview, one row per
--    (country, source, stored verdict) with what the verdict WOULD become under
--    the §4e gate off vs on.
--
--    Exists because service_role deliberately has NO table SELECT (0033: the
--    pipeline reaches the DB through RPCs only), so `npm run audit:live-db`
--    cannot read jobs directly. Same shape and stance as store_summary (0016):
--    SECURITY DEFINER, stable, service_role only, reads nothing it does not
--    aggregate. It NEVER writes — it is the safe way to see what step 3 would do
--    before step 3 does it.
-- ----------------------------------------------------------------------------
create or replace function public.eligibility_census(
  p_countries                text[],
  p_regions                  text[],
  p_timezones                integer[],
  p_sponsor_countries        text[],
  p_allow_unresolved_sponsor boolean,
  p_serve_countries          text[]
)
returns table (
  country       text,
  source_name   text,
  status        text,
  stored        text,
  verdict_gate_off text,
  verdict_gate_on  text,
  n             bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    j.country,
    j.source_name,
    j.status,
    j.audience_verdict as stored,
    public.audience_verdict_of(
      j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
      j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones,
      j.country, p_sponsor_countries, p_allow_unresolved_sponsor,
      p_serve_countries, false) as verdict_gate_off,
    public.audience_verdict_of(
      j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
      j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones,
      j.country, p_sponsor_countries, p_allow_unresolved_sponsor,
      p_serve_countries, true) as verdict_gate_on,
    count(*) as n
  from public.jobs j
  group by 1, 2, 3, 4, 5, 6;
$$;

-- ----------------------------------------------------------------------------
-- 5. Lock down — same model as 0009/0011/0020/0037. The two helpers are pure and
--    kept off `public` (their SECURITY DEFINER caller runs as owner); the
--    recompute RPC is service_role only.
-- ----------------------------------------------------------------------------
revoke all on function public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[],
  text, text[], boolean, text[], boolean) from public;

revoke all on function public.unknown_unless_out_of_scope(
  text, text, text[], boolean) from public;

revoke all on function public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean, text[], boolean) from public;
grant execute on function public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean, text[], boolean) to service_role;

-- Read-only preview: service_role only, exactly like store_summary (0016).
revoke all on function public.eligibility_census(
  text[], text[], integer[], text[], boolean, text[]) from public;
grant execute on function public.eligibility_census(
  text[], text[], integer[], text[], boolean, text[]) to service_role;

-- ============================================================================
-- ORDER OF OPERATIONS — this matters, do not reorder.
--
--   Unlike 0037, this migration does NOT depend on a back-fill: jobs.country is
--   already populated for the two sources that emit it (done 2026-08-15). But it
--   IS paired with a pipeline change (the "Remote - US" label rule), and that
--   half reaches stored rows only through a fetch.
--
--   1. Apply this migration. On its own it changes NO data — it only redefines
--      the functions.
--   2. Deploy the pipeline change and run ONE fetch:all with
--        INGEST_ELIGIBILITY_FILTER=off
--      so the new verdicts are WRITTEN but nothing is dropped. Verify with the
--      census below before going further: rows judged ineligible while the gate
--      is ON are dropped before the write, and no later recompute can bring them
--      back (ARCHITECTURE.md §4b, one-way lean).
--   3. Only then recompute the rows the fetch did not touch:
--
--        select public.recompute_audience_verdict(
--          '{DZ,MA,TN,LY,MR}', '{AFRICA,MENA,EMEA}', '{0,1,2,3}',
--          '{CA,FR,IT,BE,AU,ES}', false,
--          '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}', true);
--
--      Use values matching src/config.ts EXACTLY. ⚠ RUN IT IN THE SQL EDITOR,
--      NOT OVER PostgREST — as an RPC it is service_role and inherits the
--      statement_timeout that returned 57014 on 2026-08-15 (0030 leaves
--      postgres/service_role without an override, so the editor has room).
--      It is atomic: a timeout rolls back and costs only time.
--   4. Purge is a SEPARATE, deliberate step: prune_ineligible_jobs(false) counts,
--      (true) deletes. 0039 makes it keep rows users have saved.
--
-- CENSUS — run BEFORE step 3 to see what the gate would move, and after step 2
-- to confirm it moved what you expected.
--   select country,
--          count(*) filter (where audience_verdict = 'unknown')    as still_unknown,
--          count(*) filter (where audience_verdict = 'ineligible') as ineligible,
--          count(*) filter (where audience_verdict = 'eligible')   as eligible
--     from public.jobs
--    where status = 'active'
--    group by country
--    order by 2 desc nulls last;
--
-- PREDICATE MIRROR SPOT-CHECKS (the cases that pin this change)
--   -- unclaimed on-site row OUT of scope => ineligible (the behaviour change):
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site',null,
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'US','{CA,FR,IT,BE,AU,ES}',false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',true);                 -- ineligible
--   -- ...and IN scope => still 'unknown'. The gate NARROWS; it never promotes:
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site',null,
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'FR','{CA,FR,IT,BE,AU,ES}',false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',true);                 -- unknown
--   -- REMOTE IS UNTOUCHED, whatever the country (guard 2 — the §4d error):
--   select public.audience_verdict_of(false,'{}','{}',null,'remote',null,
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'US','{CA,FR,IT,BE,AU,ES}',false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',true);                 -- unknown
--   -- a STATED EMEA claim outranks the country (the 74 live rows):
--   select public.audience_verdict_of(false,'{EMEA}','{}',null,'remote','not_required',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'US','{CA,FR,IT,BE,AU,ES}',false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',true);                 -- eligible
--   -- unresolvable country stays 'unknown' (recoverable, unlike a dropped row):
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site',null,
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     null,'{CA,FR,IT,BE,AU,ES}',false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',true);                 -- unknown
--   -- whitespace/case normalisation agrees with TS .trim().toUpperCase().
--   -- chr() rather than an E-string so no raw control character can ever sit
--   -- inside this file and break out of the comment when pasted:
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site',null,
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     chr(9) || 'us' || chr(10), '{CA,FR,IT,BE,AU,ES}', false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',true);                 -- ineligible
--   -- gate OFF reproduces the pre-§4e verdict exactly:
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site',null,
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'US','{CA,FR,IT,BE,AU,ES}',false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',false);                -- unknown
--   -- §4d SPONSORED route is untouched by the new args:
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'FR','{CA,FR,IT,BE,AU,ES}',false,
--     '{DZ,MA,TN,LY,MR,CA,FR,IT,BE,AU,ES}',true);                 -- eligible
--   -- guards fire on an empty list:
--   select public.recompute_audience_verdict(
--     '{DZ}','{AFRICA}','{0,1,2,3}','{CA}', false, '{}', true);   -- ERROR 22023
-- ============================================================================

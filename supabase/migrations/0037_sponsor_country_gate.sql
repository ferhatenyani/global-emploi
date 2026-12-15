-- ============================================================================
-- JobMarket — bound the VISA-SPONSORED (relocation) route to a set of
-- DESTINATION countries (mirror of the src/eligibility/evaluate.ts change).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0020_eligibility_tz_soft_fallback.sql.
-- Idempotent: functions are drop/create; grants are re-applied at the end.
--
-- ⚠ READ "ORDER OF OPERATIONS" AT THE BOTTOM BEFORE RUNNING THE RECOMPUTE.
--   Running recompute_audience_verdict() before the pipeline has back-filled
--   jobs.country would mark EVERY sponsored row ineligible. That is the one way
--   this migration can hurt you, and it is entirely avoidable.
--
-- WHY
--   'sponsored' means the employer relocates and sponsors a foreign hire, so the
--   CANDIDATE's country is moot — that is why the branch sits above the location
--   check, and it is unchanged. But "candidate location is moot" was silently
--   also saying "any DESTINATION on earth qualifies": a sponsored role in Tokyo,
--   Singapore or San Francisco scored 'eligible' identically to one in Paris.
--   The board serves a specific list of destination markets, so the relocation
--   route is now bounded by the JOB's own country.
--
--   Measured on the live serving set (2026-08-09), 3,128 sponsored rows:
--     in the six destination countries      188   6.0%   (ats 185 / arbeitnow 3)
--     resolved, out of scope              2,404  76.9%   (GB 915, US 807, DE 325…)
--     unresolvable location label           536  17.1%   (null / "Hybrid" / "In-Office")
--   NOTE: that census predates the remote-exemption fix (2026-08-15) and so
--   OVERSTATES the "out of scope" bucket — sponsored rows that are also
--   is_remote='remote' are no longer gated at all. The error is in the
--   conservative direction (fewer rows are judged ineligible than shown here).
--
--   REMOTE LISTINGS ARE UNAFFECTED, and that is ENFORCED BY THE PREDICATE, not
--   assumed of the inputs. The gate is skipped whenever is_remote = 'remote',
--   whatever the visa field says. This matters because visa and is_remote are
--   INDEPENDENT axes: 'remote' + 'sponsored' is a real, live combination (an
--   Arbeitnow slug appearing in both the ?remote=true and ?visa_sponsorship=true
--   views keeps the 'sponsored' tag), and judging such a row by the employer's
--   office country would drop a job that needs no relocation at all. A remote row
--   falls through to loc_open and keeps its pre-gate verdict — verify with the
--   spot-checks at the bottom.
--
-- WHERE THE COUNTRY COMES FROM
--   jobs.country, newly populated by the normalizers via the curated resolver in
--   src/location/ (free-text label → ISO-2, e.g. "Paris, France" → FR, "Hybrid"
--   → NULL). It was hardcoded NULL for every active source until now, which is
--   why this migration is paired with a re-ingest rather than a bare recompute.
--
-- TS IS CANONICAL. This must match src/eligibility/evaluate.ts exactly:
--   const requiresRelocation = job.is_remote !== 'remote';
--   if (e.visa === 'sponsored' && requiresRelocation) {
--     const raw = job.location.country;
--     const jobCountry = raw && raw.trim() ? raw.trim().toUpperCase() : null;
--     if (jobCountry === null)
--       return audience.allowUnresolvedSponsorCountry ? 'unknown' : 'ineligible';
--     return audience.sponsorCountries.includes(jobCountry) ? 'eligible' : 'ineligible';
--   }
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. audience_verdict_of(...) — 12 args now: the 9 from 0011/0020 plus the job's
--    country and the two sponsor-gate knobs. Only the 'sponsored' branch
--    changes; loc_open and everything below it are byte-identical to 0020.
--
--    The 9-arg form is dropped rather than kept as an overload ON PURPOSE: a
--    surviving old signature would still answer 'eligible' for every sponsored
--    row, and the next person to call it would silently get the pre-gate rule.
-- ----------------------------------------------------------------------------
-- The PRE-0037 signatures (0011/0020) — replaced by the wider forms below.
drop function if exists public.recompute_audience_verdict(text[], text[], integer[]);
drop function if exists public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[]);
-- ...and the NEW signatures too, so re-running this file is genuinely idempotent
-- (`create function` errors on an existing signature; `create or replace` is not
-- usable here because the drop order also has to survive a partial first run).
drop function if exists public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean);
drop function if exists public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[],
  text, text[], boolean);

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
  p_allow_unresolved_sponsor boolean
)
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  loc_open     boolean;
  job_country  text;
begin
  -- ---- Relocation route: candidate location is moot, DESTINATION is not. ----
  -- Mirror of the TS branch. btrim+nullif makes '' behave as NULL exactly like
  -- the TS `raw.trim() ? ... : null`, so a blank country can't be a "country"
  -- here while being NULL there.
  -- `p_is_remote is distinct from 'remote'` mirrors the TS `requiresRelocation`
  -- guard: a fully-remote row is worked from where the candidate already lives,
  -- so the employer's country must not judge it. It falls through to loc_open
  -- below and keeps its pre-gate verdict. NULL is-distinct-from 'remote' is TRUE,
  -- matching JS `null !== 'remote'`, so an unknown arrangement stays gated.
  if p_visa = 'sponsored' and p_is_remote is distinct from 'remote' then
    job_country := nullif(upper(btrim(coalesce(p_job_country, ''))), '');

    if job_country is null then
      -- Unresolvable location. Not evidence of being in scope, so the strict
      -- default is a confident 'ineligible'; the lenient mode holds it as
      -- 'unknown' (kept + shown, never claimed) while the gazetteer is tuned.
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

  -- ---- Everything below is UNCHANGED from 0020 -----------------------------
  -- locationOpen: worldwide OR shared region OR shared country are HARD signals.
  -- The timezone overlap is a SOFT FALLBACK — consulted ONLY when the job states
  -- NO explicit geo lock (no regions AND no countries).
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
-- 2. recompute_audience_verdict(...) — re-derives every row's verdict from the
--    stored facts + jobs.country when the audience OR the destination list
--    changes, WITHOUT re-ingesting.
--
--    The empty-list guard mirrors config.ts requireIso2List() and follows the
--    expire_stale_jobs(p_days < 1) precedent from 0013: a parameter whose bad
--    value would quietly destroy a whole route must RAISE, not degrade. Passing
--    NULL or '{}' here would coalesce to "no destination qualifies" and mark
--    every sponsored row ineligible.
-- ----------------------------------------------------------------------------
create function public.recompute_audience_verdict(
  p_countries                text[],
  p_regions                  text[],
  p_timezones                integer[],
  p_sponsor_countries        text[],
  p_allow_unresolved_sponsor boolean default false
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

  update public.jobs j
     set audience_verdict = public.audience_verdict_of(
           j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
           j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones,
           j.country, p_sponsor_countries, p_allow_unresolved_sponsor)
   where j.audience_verdict is distinct from public.audience_verdict_of(
           j.elig_worldwide, j.elig_regions, j.elig_countries, j.elig_timezones,
           j.is_remote, j.elig_visa, p_countries, p_regions, p_timezones,
           j.country, p_sponsor_countries, p_allow_unresolved_sponsor);

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. Lock down — same model as 0009/0011/0020. audience_verdict_of is a pure
--    helper kept off `public` (its SECURITY DEFINER caller runs as owner);
--    the recompute RPC is service_role only.
-- ----------------------------------------------------------------------------
revoke all on function public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[],
  text, text[], boolean) from public;

revoke all on function public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean) from public;
grant execute on function public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean) to service_role;

-- ============================================================================
-- ORDER OF OPERATIONS — this matters, do not reorder.
--
--   jobs.country is NULL on every existing row (every active source hardcoded it
--   until this change). The gate reads that column. So recomputing FIRST would
--   see "unresolved" for all 3,128 sponsored rows and, under the strict default,
--   mark every one of them ineligible.
--
--   1. Apply this migration. On its own it changes NO data — it only redefines
--      the two functions.
--   2. Deploy the pipeline change and run ONE fetch:all with
--        INGEST_ELIGIBILITY_FILTER=off
--      upsert_jobs writes both `country` (from the new resolver) and the
--      TS-computed `audience_verdict`, so the serving set converges on its own.
--      Keep the gate OFF for this pass: 'ineligible' rows are DROPPED before the
--      write when it is on, and a row that was never stored cannot be recovered
--      by any later recompute — see ARCHITECTURE.md §4b "one-way lean".
--   3. Only then, and only if you want rows the fetch did not touch re-judged:
--
--        select public.recompute_audience_verdict(
--          '{DZ,MA,TN,LY,MR}', '{AFRICA,MENA,EMEA}', '{0,1,2,3}',
--          '{CA,FR,IT,BE,AU,ES}', false);
--
--      Use the values that match src/config.ts EXACTLY.
--   4. Cleanup of the now-ineligible backlog is deliberately NOT part of this
--      migration. Passive drain (the staleness sweep stops refreshing them) is
--      reversible; prune_ineligible_jobs(true) is not. Dry-run first:
--        select public.prune_ineligible_jobs(false);   -- counts only
--
-- PREDICATE MIRROR SPOT-CHECKS (the cases that pin this change)
--   -- sponsored in a destination country => eligible:
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'FR','{CA,FR,IT,BE,AU,ES}',false);                      -- eligible
--   -- sponsored outside it => ineligible (this is the behaviour change):
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'US','{CA,FR,IT,BE,AU,ES}',false);                      -- ineligible
--   -- sponsored, unresolvable location, strict vs lenient:
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     null,'{CA,FR,IT,BE,AU,ES}',false);                      -- ineligible
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     null,'{CA,FR,IT,BE,AU,ES}',true);                       -- unknown
--   -- lower-case country still matches (schema does not pin case):
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'fr','{CA,FR,IT,BE,AU,ES}',false);                      -- eligible
--   -- REMOTE IS UNTOUCHED: worldwide remote job sitting in the US => eligible,
--   -- exactly as before the gate:
--   select public.audience_verdict_of(true,'{}','{}',null,'remote','not_required',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'US','{CA,FR,IT,BE,AU,ES}',false);                      -- eligible
--   -- ...INCLUDING a remote row that ALSO carries 'sponsored' (the live Arbeitnow
--   -- both-feeds case). The office country must not judge it; it is the pair of
--   -- checks that actually pins "remote is untouched":
--   select public.audience_verdict_of(true,'{}','{}',null,'remote','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'DE','{CA,FR,IT,BE,AU,ES}',false);                      -- eligible
--   select public.audience_verdict_of(true,'{}','{}',null,'remote','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     null,'{CA,FR,IT,BE,AU,ES}',false);                      -- eligible
--   -- but HYBRID still relocates, so it stays gated:
--   select public.audience_verdict_of(true,'{}','{}',null,'hybrid','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'DE','{CA,FR,IT,BE,AU,ES}',false);                      -- ineligible
--   -- tz-only remote job (the 0020 soft fallback) still eligible:
--   select public.audience_verdict_of(false,'{}','{}','{2}','remote','not_required',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     null,'{CA,FR,IT,BE,AU,ES}',false);                      -- eligible
--   -- explicit FR candidate-lock still ineligible (0020 geo-lock rule intact):
--   select public.audience_verdict_of(false,'{}','{FR}','{1}','remote','not_required',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     'FR','{CA,FR,IT,BE,AU,ES}',false);                      -- ineligible
--   -- guard fires on an empty destination list:
--   select public.recompute_audience_verdict(
--     '{DZ}','{AFRICA}','{0,1,2,3}','{}', false);             -- ERROR 22023
-- ============================================================================

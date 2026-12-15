-- ============================================================================
-- JobMarket — harden the sponsored-destination gate's TWO input boundaries.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0037_sponsor_country_gate.sql.
-- Idempotent: `create or replace` (signatures are UNCHANGED from 0037) plus a
-- drop-then-add for the constraint. Changes NO row's verdict on its own.
--
-- Both defects below are the SAME shape: TS validates an input that the SQL
-- mirror does not, so a value that is impossible in TS is merely wrong in SQL —
-- and "wrong" here means 'ineligible', silently, for a whole route.
--
-- ----------------------------------------------------------------------------
-- DEFECT 1 (the destructive one) — recompute_audience_verdict's guard checked
-- EMPTINESS but not SHAPE.
--
--   0037 guards `p_sponsor_countries is null or array_length(...) = 0` because an
--   empty destination list marks every sponsored row ineligible. But two badly
--   shaped NON-empty lists reach exactly that outcome and sail straight through:
--
--     '{NULL}'                 array_length = 1, so the guard passes.
--                              `job_country = any('{NULL}')` is NULL, the CASE
--                              falls to ELSE, every row => 'ineligible'.
--     '{ca,fr,it,be,au,es}'    p_sponsor_countries is the ONE input the function
--                              does not upper(), while p_job_country IS
--                              upper()ed. 'FR' = any('{fr}') is false, so every
--                              row => 'ineligible'.
--
--   Reproduced on a scratch PG 18 cluster against 0037 as shipped: both calls
--   returned rows_changed = 2 on a 4-row fixture, flipping every non-remote
--   sponsored row (FR + CA, both IN the destination list) to 'ineligible'. The
--   remote sponsored row was correctly untouched — the exemption is not at fault.
--
--   config.ts cannot produce either: requireIso2List() rejects non-/^[A-Z]{2}$/
--   and upperList() upper-cases first. So the ONLY way to reach this is a human
--   typing the runbook call in the SQL editor — which is precisely the audience
--   0037's own note ("Use the values that match src/config.ts EXACTLY") was
--   addressing with prose. Per the expire_stale_jobs(p_days < 1) precedent from
--   0013, a parameter whose bad value quietly destroys a route must RAISE.
--
--   Fixed for p_countries and p_regions too, NOT only p_sponsor_countries: a
--   lower-case p_countries makes every geo-locked job's country overlap fail
--   (elig_countries are uppercase, zod-enforced) and lands the same route-wide
--   'ineligible'. Same typo, same line of the same runbook, same blast radius.
--   p_timezones is deliberately NOT guarded: it is a soft fallback consulted only
--   when a job states no geo lock, so a bad value narrows nothing destructively.
--
-- ----------------------------------------------------------------------------
-- DEFECT 2 (latent) — btrim(text) strips SPACES ONLY; JS .trim() strips all of
-- ECMA-262 WhiteSpace + LineTerminator.
--
--   0037 mirrors the TS `raw.trim()` with `btrim(coalesce(p_job_country,''))`.
--   One-argument btrim defaults to stripping U+0020 and nothing else. Measured
--   on the same scratch cluster, same audience, 8 of 9 whitespace forms diverge —
--   only the plain space agrees:
--
--     p_job_country      TS            SQL (0037)
--     ' FR '             eligible      eligible      <- the only agreeing case
--     '\tFR'             eligible      ineligible
--     'FR\n'             eligible      ineligible
--     'FR\r'             eligible      ineligible
--     '\vFR' '\fFR'      eligible      ineligible
--     '\u00A0FR' (NBSP) eligible      ineligible
--     '\uFEFFFR' (BOM)  eligible      ineligible
--     '\t' (ws only)     unknown       ineligible    <- lenient mode only
--
--   The last row is the sharper one: under allow_unresolved = true, TS trims to
--   '' => null => 'unknown' (kept + shown), while SQL keeps a one-tab "country"
--   that matches nothing => 'ineligible' (hidden). Same root cause as the ''/NULL
--   case 0037 DID handle — that fix was just incomplete, having varied only the
--   space character.
--
--   Not reachable through the pipeline today (src/location/resolveJobCountry
--   emits clean ISO-2 or null), but jobs.country is plain `text`: a hand-written
--   backfill, a CSV import or a future source reintroduces it. Closed at BOTH
--   ends — the trim now matches JS exactly, and the column gets a CHECK.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Shape assertion helper. One place, so the three guarded parameters cannot
--    drift apart. Kept off `public` like audience_verdict_of — its callers are
--    SECURITY DEFINER and run as owner.
--
--    `collate "C"` pins [A-Z] to ASCII. Postgres range expressions are documented
--    as collation-sensitive; the JS regex this mirrors (/^[A-Z]{2}$/) is not. On
--    en_US.UTF-8 the two happen to agree today, and this keeps them agreeing on a
--    cluster where they would not.
-- ----------------------------------------------------------------------------
create or replace function public.assert_token_list(
  p_label           text,
  p_values          text[],
  p_pattern         text,
  p_require_nonempty boolean,
  p_hint            text
)
returns void
language plpgsql
immutable
set search_path = public
as $$
declare
  bad text;
begin
  if p_require_nonempty
     and (p_values is null or coalesce(array_length(p_values, 1), 0) = 0) then
    raise exception using
      errcode = '22023',
      message = format('%s must list at least one value', p_label),
      hint    = p_hint;
  end if;

  -- NULL elements need the explicit test: `null !~ '...'` is NULL, not true, so
  -- a NULL would otherwise pass the pattern check unnoticed. That is the exact
  -- hole '{NULL}' walked through.
  select string_agg(quote_nullable(c), ', ' order by ord)
    into bad
    from unnest(coalesce(p_values, '{}'::text[])) with ordinality as u(c, ord)
   where c is null or (c collate "C") !~ p_pattern;

  if bad is not null then
    raise exception using
      errcode = '22023',
      message = format('%s: bad value(s) %s — must match %s', p_label, bad, p_pattern),
      hint    = p_hint;
  end if;
end;
$$;

revoke all on function public.assert_token_list(text, text[], text, boolean, text) from public;

-- ----------------------------------------------------------------------------
-- 2. audience_verdict_of — signature and every branch UNCHANGED from 0037. The
--    only edit is the whitespace set handed to btrim on the sponsored branch.
-- ----------------------------------------------------------------------------
create or replace function public.audience_verdict_of(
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
  -- Every code point JS String.prototype.trim() strips: ECMA-262 WhiteSpace
  -- (TAB, VT, FF, SP, NBSP, ZWNBSP + Unicode Zs) and LineTerminator (LF, CR, LS,
  -- PS). btrim's one-argument form strips U+0020 and NOTHING ELSE, which is what
  -- made '\tFR' a country here and 'FR' there. U+180E is deliberately absent —
  -- it left Zs in Unicode 6.3 and modern JS engines no longer trim it.
  ws constant text :=
       E'\u0009\u000A\u000B\u000C\u000D\u0020'                          -- TAB LF VT FF CR SP
    || E'\u00A0\u1680'                                                  -- NBSP, OGHAM SPACE MARK
    || E'\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200A'  -- EN/EM/THIN/HAIR quad
    || E'\u2028\u2029\u202F\u205F\u3000\uFEFF';                          -- LS PS NNBSP MMSP IDSP ZWNBSP
begin
  -- ---- Relocation route: candidate location is moot, DESTINATION is not. ----
  -- Mirror of the TS branch. btrim(...,ws)+nullif makes '' AND any all-whitespace
  -- label behave as NULL exactly like the TS `raw.trim() ? ... : null`.
  -- `p_is_remote is distinct from 'remote'` mirrors the TS `requiresRelocation`
  -- guard: a fully-remote row is worked from where the candidate already lives,
  -- so the employer's country must not judge it. It falls through to loc_open
  -- below and keeps its pre-gate verdict. NULL is-distinct-from 'remote' is TRUE,
  -- matching JS `null !== 'remote'`, so an unknown arrangement stays gated.
  if p_visa = 'sponsored' and p_is_remote is distinct from 'remote' then
    job_country := nullif(upper(btrim(coalesce(p_job_country, ''), ws)), '');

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

  -- ---- Everything below is UNCHANGED from 0020/0037 ------------------------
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
-- 3. recompute_audience_verdict — signature and UPDATE body UNCHANGED from 0037.
--    The only edit is the guard block, which now validates SHAPE, not just
--    emptiness, and covers the audience lists as well as the destination list.
-- ----------------------------------------------------------------------------
create or replace function public.recompute_audience_verdict(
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
  -- Mirrors config.ts: requireIso2List() for the destination list, upperList()
  -- for the audience lists. Anything these reject is unreachable from the
  -- pipeline and can only arrive from a hand-typed call.
  perform public.assert_token_list(
    'recompute_audience_verdict: p_sponsor_countries', p_sponsor_countries,
    '^[A-Z]{2}$', true,
    'Destination markets for the visa-sponsored route, uppercase ISO 3166-1 alpha-2. '
    'An empty, NULL-bearing or lower-case list marks EVERY visa-sponsored job ineligible. '
    'Pass e.g. ''{CA,FR,IT,BE,AU,ES}'' — the value of AUDIENCE_SPONSOR_COUNTRIES.');

  perform public.assert_token_list(
    'recompute_audience_verdict: p_countries', p_countries,
    '^[A-Z]{2}$', false,
    'Audience candidate countries, uppercase ISO 3166-1 alpha-2. A lower-case list '
    'overlaps no job''s elig_countries and marks every geo-locked job ineligible. '
    'Pass e.g. ''{DZ,MA,TN,LY,MR}'' — the value of AUDIENCE_COUNTRIES.');

  perform public.assert_token_list(
    'recompute_audience_verdict: p_regions', p_regions,
    '^[A-Z][A-Z_]*$', false,
    'Audience region tokens, uppercase REGION_TOKENS (src/types.ts). '
    'Pass e.g. ''{AFRICA,MENA,EMEA}'' — the value of AUDIENCE_REGIONS.');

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
-- 4. jobs.country — pin the column to the shape every producer already emits.
--
--    src/location/resolveJobCountry returns clean ISO-2 or null, and
--    JobLocationSchema now enforces /^[A-Z]{2}$/ so a dirty value is dropped
--    per-job at validation (runSource.ts) rather than failing a whole upsert
--    batch. This constraint is the backstop for the writers that do NOT go
--    through the pipeline — hand-written backfills, CSV imports, SQL-editor
--    UPDATEs — which is exactly how a whitespace-bearing country would arrive.
--
--    NOT VALID on purpose: it enforces every INSERT and UPDATE from now on but
--    never scans the existing table, so this migration cannot fail on legacy
--    data. Validate it separately once you have checked for violators — see the
--    runbook at the bottom.
-- ----------------------------------------------------------------------------
--    Added conditionally rather than drop-then-add: once you have run the
--    VALIDATE below, a second run of this file must not silently demote the
--    constraint back to NOT VALID.
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.jobs'::regclass
       and conname  = 'jobs_country_iso2_chk'
  ) then
    alter table public.jobs add constraint jobs_country_iso2_chk
      check (country is null or (country collate "C") ~ '^[A-Z]{2}$') not valid;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5. Lock down — same model as 0009/0011/0020/0037. `create or replace` keeps
--    existing grants; these are re-applied so a fresh run lands identically.
-- ----------------------------------------------------------------------------
revoke all on function public.audience_verdict_of(
  boolean, text[], text[], integer[], text, text, text[], text[], integer[],
  text, text[], boolean) from public;

revoke all on function public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean) from public;
grant execute on function public.recompute_audience_verdict(
  text[], text[], integer[], text[], boolean) to service_role;

-- ============================================================================
-- RUNBOOK
--
--   1. Apply this file. It changes NO data: two function bodies and one
--      NOT VALID constraint.
--   2. Check for pre-existing violators (expect 0 rows — every producer already
--      emits ISO-2 or NULL):
--
--        select country, count(*) from public.jobs
--         where country is not null and (country collate "C") !~ '^[A-Z]{2}$'
--         group by 1 order by 2 desc;
--
--   3. If that is empty, promote the constraint so it covers the whole table:
--
--        alter table public.jobs validate constraint jobs_country_iso2_chk;
--
--      If it is NOT empty, fix those rows first — they are silently mis-judged
--      on the sponsored branch today. `update public.jobs set country = null
--      where <the violators>` is the safe move: NULL is 'unresolved', which the
--      gate handles explicitly.
--
-- GUARD CHECKS (each must ERROR with 22023 — this is the whole point of the file)
--   select public.recompute_audience_verdict('{DZ}','{AFRICA}','{0,1,2,3}','{}',       false);
--   select public.recompute_audience_verdict('{DZ}','{AFRICA}','{0,1,2,3}','{NULL}',   false);
--   select public.recompute_audience_verdict('{DZ}','{AFRICA}','{0,1,2,3}','{ca,fr}',  false);
--   select public.recompute_audience_verdict('{DZ}','{AFRICA}','{0,1,2,3}','{FRA}',    false);
--   select public.recompute_audience_verdict('{dz}','{AFRICA}','{0,1,2,3}','{CA,FR}',  false);
--   select public.recompute_audience_verdict('{DZ}','{africa}','{0,1,2,3}','{CA,FR}',  false);
--   -- ...and the good call still works (0 rows changed on a converged table):
--   select public.recompute_audience_verdict(
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}','{CA,FR,IT,BE,AU,ES}', false);
--
-- WHITESPACE MIRROR CHECKS (all four must be 'eligible' — they were 'ineligible')
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     E'\tFR','{CA,FR,IT,BE,AU,ES}',false);                 -- eligible
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     E'FR\n','{CA,FR,IT,BE,AU,ES}',false);                 -- eligible
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     E'\u00A0FR','{CA,FR,IT,BE,AU,ES}',false);                 -- eligible (NBSP)
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     E'\uFEFFFR','{CA,FR,IT,BE,AU,ES}',false);                 -- eligible (BOM)
--   -- whitespace-only is UNRESOLVED, not a country — lenient mode must say so:
--   select public.audience_verdict_of(false,'{}','{}',null,'on_site','sponsored',
--     '{DZ,MA,TN,LY,MR}','{AFRICA,MENA,EMEA}','{0,1,2,3}',
--     E'\t','{CA,FR,IT,BE,AU,ES}',true);                    -- unknown
--
-- The 0037 spot-checks all still hold unchanged; re-run them if you want the
-- full mirror pinned. Nothing in this file moves a verdict for a clean input.
-- ============================================================================

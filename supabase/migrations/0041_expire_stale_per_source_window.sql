-- ============================================================================
-- JobMarket — per-SOURCE staleness windows for expire_stale_jobs().
--
-- Paste into the Supabase SQL editor and run once, AFTER
-- 0040_out_of_scope_country_gate.sql. Idempotent (drop-if-exists + create);
-- changes NO row on its own — it only changes how a LATER sweep judges age.
--
-- WHY
--   The staleness sweep (0003, floor added in 0013) applies ONE grace window to
--   every source: "active, and not re-seen in p_days days" → expired. That is
--   correct while every source re-sees its whole inventory at a similar rate,
--   which was true of the boards we had — Himalayas/Jobicy pull a freshest
--   window and re-list the same jobs every cycle, so 3 days is generous.
--
--   `job_bank` (ARCHITECTURE.md §4f) breaks the assumption. Its Atom feed is a
--   rolling ~48 HOUR window over a board carrying 7,861 foreign-candidate
--   postings (measured 2026-08-24), and Job Bank postings stay open for weeks —
--   ~65 days of inventory at ~120 new postings/day. A row therefore stops
--   appearing in the feed about two days after it is posted, while the employer
--   is still hiring. On the shared 3-day window every Job Bank job would be
--   expired ~5 days after ingest and the board would show a permanently
--   truncated slice of a live source.
--
--   Raising EXPIRY_STALE_DAYS globally is not the fix: it would slacken the
--   sweep for the windowed remote boards, where a tight window is exactly what
--   catches a source going quiet.
--
-- WHAT CHANGES
--   `p_overrides jsonb` maps source_name → window in days. A source present in
--   the map is judged on its own window; every other source (and any legacy
--   source_name still in the table) keeps `p_days`. Defaults preserve the old
--   call: expire_stale_jobs(3) behaves exactly as before.
--
--   ONE statement, not one pass per source. A "default pass first, per-source
--   passes after" implementation would expire the long-window rows in the
--   default pass before their own pass ever ran — the bug this migration exists
--   to prevent, so the resolution happens per row inside a single UPDATE.
--
--   The old one-argument function is DROPPED rather than left in place. Adding a
--   defaulted parameter to a create-or-replace would leave two candidates for
--   `expire_stale_jobs(3)` and PostgreSQL would reject the call as ambiguous
--   (42725), so the pipeline would start failing on a call it used to make.
--
-- VALIDATION, AND WHERE IT LIVES
--   Windows are validated HERE (each must be a whole number >= 1, same stance as
--   0013's floor) and source NAMES are validated in TypeScript
--   (config.parseStaleDaysBySource, against SOURCE_NAMES). Splitting it that way
--   is deliberate: SQL cannot know which names are current without duplicating
--   the source registry, and a typo'd name must crash the pipeline at startup
--   rather than silently leave that source on the default window.
-- ============================================================================

-- Adding a defaulted parameter would create an ambiguous overload — replace it.
drop function if exists public.expire_stale_jobs(integer);

create or replace function public.expire_stale_jobs(
  p_days integer default 3,
  p_overrides jsonb default '{}'::jsonb
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
  v_overrides jsonb := coalesce(p_overrides, '{}'::jsonb);
  v_days integer;
  r record;
begin
  -- Authoritative floor (0013): a sub-1-day window (especially 0) would expire
  -- live jobs wholesale, so refuse it loudly rather than wipe the table.
  if p_days < 1 then
    raise exception 'expire_stale_jobs: p_days must be >= 1 (got %)', p_days
      using errcode = '22023';   -- invalid_parameter_value
  end if;

  if jsonb_typeof(v_overrides) <> 'object' then
    raise exception 'expire_stale_jobs: p_overrides must be a JSON object (got %)',
      jsonb_typeof(v_overrides)
      using errcode = '22023';
  end if;

  -- Validate every override BEFORE touching a row. A bad value would otherwise
  -- raise mid-UPDATE as a bare cast error, with no indication of which source
  -- carried it — and the same floor that protects p_days has to protect these.
  for r in select key, value from jsonb_each_text(v_overrides) loop
    begin
      v_days := r.value::integer;
    exception
      when others then
        raise exception 'expire_stale_jobs: window for "%" must be a whole number of days (got %)',
          r.key, coalesce(r.value, 'null')
          using errcode = '22023';
    end;

    if v_days is null or v_days < 1 then
      raise exception 'expire_stale_jobs: window for "%" must be >= 1 (got %)', r.key, r.value
        using errcode = '22023';
    end if;
  end loop;

  update public.jobs
     set status = 'expired', expired_at = now()
   where status = 'active'
     and last_seen_at < now() - make_interval(
           days => coalesce((v_overrides ->> source_name)::integer, p_days));

  get diagnostics n = row_count;
  return n;
end;
$$;

-- Pipeline-only (service role), like the other write/maintenance functions.
-- The dropped function took its grants with it, so re-apply them to the new
-- signature — a fresh DB and an upgraded one end up identical.
revoke all on function public.expire_stale_jobs(integer, jsonb) from public;
grant execute on function public.expire_stale_jobs(integer, jsonb) to service_role;

-- ============================================================================
-- Done. Sanity checks:
--   select expire_stale_jobs(0);                          -- raises 22023
--   select expire_stale_jobs(3, '{"job_bank": 0}');       -- raises 22023
--   select expire_stale_jobs(3, '{"job_bank": "x"}');     -- raises 22023
--   select expire_stale_jobs(3, '[]'::jsonb);             -- raises 22023
--   select expire_stale_jobs(3, '{"job_bank": 30}');      -- runs normally
--
-- Rows that WOULD be expired by the current windows, without expiring them:
--   select source_name, count(*)
--     from public.jobs
--    where status = 'active'
--      and last_seen_at < now() - make_interval(days => coalesce(
--            ('{"job_bank": 30}'::jsonb ->> source_name)::integer, 3))
--    group by source_name order by 2 desc;
-- ============================================================================

-- ============================================================================
-- JobMarket — ingestion run-history (observability substrate).
--
-- Paste into the Supabase SQL editor and run once, AFTER 0011_audience_timezones.sql.
-- Idempotent (table uses "if not exists"; the function is create-or-replace; the
-- policy is drop-if-exists + create; grants are no-ops if already present).
--
-- WHAT THIS ADDS, AND WHY
--   Today every `fetch:all` run only prints a per-source summary to stdout
--   (src/pipeline/report.ts). In CI that lands in GitHub Actions' 90-day,
--   non-queryable logs and is effectively lost — so we cannot answer
--   "did volume drop 40% week-over-week?", "which source is flaky?", or
--   "when did Himalayas last actually write?". The dead-man's-switch
--   (src/scripts/fetch-all.ts) already alarms on ABSOLUTE failures (no source
--   succeeded; total written < floor; a source fetched rows but validated none).
--   This table is the durable substrate that lets the NEXT step be RELATIVE
--   anomaly detection — comparing a run against a trailing baseline — and feeds a
--   future admin dashboard. (The relative-drop detector + dashboard are NOT built
--   here; this is just the store + the write path.)
--
--   One row PER SOURCE PER RUN. A `fetch:all` invocation writes N rows that share
--   one `run_id`, so a run is `where run_id = …` and a source's trend is
--   `where source_name = … order by created_at desc`.
--
-- SECURITY MODEL (identical to every other table here)
--   * service_role WRITES, exclusively through the SECURITY DEFINER RPC
--     record_ingestion_runs() below — REVOKEd from public, GRANTed to service_role
--     only. The pipeline never touches this table directly, so service_role needs
--     no table grant (its key bypasses RLS anyway).
--   * READ is ADMIN-ONLY. This is operational telemetry (source flakiness, write
--     volumes), not public job content — it follows the `notifications` send-log
--     model (admins read all; anon gets nothing) rather than the `jobs` "anyone
--     reads active rows" model. The admin back-office (apps/admin) reads it as a
--     signed-in admin; the anon-key user app never sees it.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ingestion_runs — one row per (source, run).
--    `id` is a surrogate key (a source can legitimately appear once per run_id,
--    but never rely on that for identity). `run_id` groups one fetch:all pass;
--    `created_at` is the DB clock (set by the RPC), not the host clock.
-- ----------------------------------------------------------------------------
create table if not exists public.ingestion_runs (
  id          bigint generated always as identity primary key,
  run_id      text        not null,
  source_name text        not null,
  status      text        not null,
  fetched     integer     not null default 0,
  valid       integer     not null default 0,
  invalid     integer     not null default 0,
  inserted    integer     not null default 0,
  updated     integer     not null default 0,
  expired     integer     not null default 0,
  duration_ms integer     not null default 0,
  -- Optional skip/error reason (RunSummary.message). Null on a clean 'ok' run;
  -- carries "skipped — missing config: …" or the error text otherwise. This is
  -- what turns "which source is flaky?" from a yes/no into a why.
  message     text,
  created_at  timestamptz not null default now(),
  constraint ingestion_runs_status_chk check (status in ('ok', 'skipped', 'error'))
);

-- Per-source, newest-first: "when did Himalayas last write?", w/w trend scans,
-- flakiness ratios per source.
create index if not exists ingestion_runs_source_time_idx
  on public.ingestion_runs (source_name, created_at desc);

-- Pull a whole invocation's rows together ("show me run X across all sources").
create index if not exists ingestion_runs_run_idx
  on public.ingestion_runs (run_id);

-- ----------------------------------------------------------------------------
-- 2. record_ingestion_runs(run_id, rows jsonb) — bulk-insert one run's summaries.
--    `p_rows` is [{source_name, status, fetched, valid, invalid, inserted,
--    updated, expired, duration_ms, message}, ...]. created_at defaults to now()
--    (the DB clock) and run_id is applied to every row from the scalar param, so
--    the caller passes the group id once. Returns the number of rows inserted.
--    Mirrors log_notifications() (0007): jsonb_to_recordset + get diagnostics.
-- ----------------------------------------------------------------------------
create or replace function public.record_ingestion_runs(p_run_id text, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  insert into public.ingestion_runs (
    run_id, source_name, status, fetched, valid, invalid,
    inserted, updated, expired, duration_ms, message
  )
  select
    p_run_id,
    x.source_name, x.status, x.fetched, x.valid, x.invalid,
    x.inserted, x.updated, x.expired, x.duration_ms, x.message
  from jsonb_to_recordset(p_rows) as x(
    source_name text,
    status      text,
    fetched     integer,
    valid       integer,
    invalid     integer,
    inserted    integer,
    updated     integer,
    expired     integer,
    duration_ms integer,
    message     text
  );

  get diagnostics n = row_count;
  return n;
end;
$$;

-- ----------------------------------------------------------------------------
-- 3. RLS — admin-only read; service_role writes via the RPC (bypasses RLS).
--    No anon grant/policy at all (operational telemetry is not public).
-- ----------------------------------------------------------------------------
alter table public.ingestion_runs enable row level security;

-- Table-level privilege the policy sits on top of (an RLS policy alone leaves the
-- role with 42501 — see 0005/0010). Admins are `authenticated` users; the policy
-- narrows their visible rows to is_admin(). anon is granted nothing.
revoke all on table public.ingestion_runs from anon, authenticated;
grant select on table public.ingestion_runs to authenticated;

drop policy if exists "admins read ingestion runs" on public.ingestion_runs;
create policy "admins read ingestion runs"
  on public.ingestion_runs
  for select
  to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 4. Lock the write RPC to the pipeline (service_role), like every other one.
-- ----------------------------------------------------------------------------
revoke all on function public.record_ingestion_runs(text, jsonb) from public;
grant execute on function public.record_ingestion_runs(text, jsonb) to service_role;

-- ============================================================================
-- Done. Sanity checks (run with a privileged role):
--   select public.record_ingestion_runs('run-test', $$[
--     {"source_name":"himalayas","status":"ok","fetched":3800,"valid":3800,
--      "invalid":0,"inserted":12,"updated":3788,"expired":4,"duration_ms":48213,
--      "message":null}
--   ]$$::jsonb);                                  -- 1
--   select source_name, status, valid, duration_ms, created_at
--     from public.ingestion_runs where run_id = 'run-test';
--   delete from public.ingestion_runs where run_id = 'run-test';
--
--   -- "when did each source last write?" (the dashboard's headline query):
--   select distinct on (source_name) source_name, created_at, valid, status
--     from public.ingestion_runs order by source_name, created_at desc;
-- ============================================================================

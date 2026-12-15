-- ============================================================================
-- JobMarket — RLS read gate: anon/auth see ACTIVE *and audience-eligible* jobs.
--
-- Paste into the Supabase SQL editor and run once, AFTER 0027_profiles_status.sql.
-- Idempotent (drop-if-exists + create policy; safe to re-run).
--
-- WHY
--   The original "public read active jobs" policy from 0001 only filters on
--   status = 'active'. That means a confident-'ineligible' job (one the audience
--   provably cannot take — see 0009) is still SELECT-able by the browser and can
--   surface on the board, even though the app treats eligible + unknown as the
--   served set everywhere else (jobs_audience_active_idx, prune_ineligible_jobs).
--   This closes that gap at the RLS layer so the database never hands an
--   ineligible row to an anon/auth reader.
--
-- SAFETY
--   audience_verdict is NOT NULL DEFAULT 'unknown' with a CHECK constraint (0009),
--   so the `<> 'ineligible'` predicate has no NULL three-valued-logic surprise —
--   'unknown' and 'eligible' rows both pass, only confident-'ineligible' is hidden.
--   The predicate is identical to jobs_audience_active_idx's partial-index WHERE
--   (0009), so anon/auth board reads stay index-covered.
--
--   Writes are unaffected: the pipeline uses the service-role key, which bypasses
--   RLS entirely.
-- ============================================================================

drop policy if exists "public read active jobs" on public.jobs;
create policy "public read active jobs"
  on public.jobs
  for select
  to anon, authenticated
  using (status = 'active' and audience_verdict <> 'ineligible');

-- ============================================================================
-- Done. Sanity checks:
--   -- policy predicate is in place:
--   select polname, pg_get_expr(polqual, polrelid)
--     from pg_policy where polname = 'public read active jobs';
--
--   -- (open an anon-key session) an active+ineligible row must NOT be visible:
--   select count(*) from public.jobs
--    where status = 'active' and audience_verdict = 'ineligible';   -- expect 0 to anon
-- ============================================================================

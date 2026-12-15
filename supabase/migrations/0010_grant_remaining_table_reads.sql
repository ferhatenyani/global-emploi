-- ============================================================================
-- JobMarket — grant the browser roles the table privileges their RLS policies
-- need (domains, profiles, saved_jobs, notifications). RLS still gates rows.
--
-- Paste into the Supabase SQL editor and run once, AFTER
-- 0002_users_profiles_notifications.sql. Idempotent (grants are no-ops if
-- already present).
--
-- Why this is needed (same reason as 0005 for `jobs`):
--   0002 enables RLS on these four tables and adds policies, but in Postgres an
--   RLS policy only ever GRANTS access ON TOP OF table-level privileges — it
--   never substitutes for them. Without a table GRANT, anon / authenticated get
--   "permission denied for table <t>" (42501) and the policy is never even
--   evaluated. 0005 fixed this for `jobs`; this migration covers the rest, so the
--   user app and admin back-office stop hitting 42501 when wired to Supabase.
--
-- Each grant matches EXACTLY the operations that table's 0002 policies allow:
--   domains       — "anyone reads domains" (SELECT)                  -> SELECT
--   profiles      — read own/all (SELECT) + update own (UPDATE)      -> SELECT, UPDATE
--   saved_jobs    — "manage own bookmarks" (FOR ALL) + admin SELECT  -> SELECT, INSERT, UPDATE, DELETE
--   notifications — read own/all (SELECT only; writes are pipeline)  -> SELECT
--
-- Role choice mirrors the spirit of 0005: the public dropdown list (`domains`)
-- goes to anon + authenticated; the per-user tables go to `authenticated` only
-- (anon would be harmless — RLS yields no rows for an anonymous session — but
-- unnecessary). The pipeline (service_role) gets NO table grants here: it writes
-- exclusively through the SECURITY DEFINER RPCs.
-- ============================================================================

-- domains: curated reference list shown in the profile dropdown — public read.
grant select on public.domains to anon, authenticated;

-- profiles: a signed-in user reads own (admins read all) and updates own. The
-- 0002 UPDATE policy's WITH CHECK still pins `role`, so this grant cannot let a
-- user self-promote.
grant select, update on public.profiles to authenticated;

-- saved_jobs: "users manage own bookmarks" is a FOR ALL policy, so the role
-- needs the full CRUD set; RLS still scopes every row to auth.uid() = user_id.
grant select, insert, update, delete on public.saved_jobs to authenticated;

-- notifications: users (and admins) only READ; the pipeline (service_role) is the
-- sole writer via its RPCs, so SELECT is all the browser role needs.
grant select on public.notifications to authenticated;

-- ============================================================================
-- Done. Sanity check (run as authenticated, e.g. from the app with a user JWT):
--   select count(*) from public.domains;          -- 29, not 42501
--   select * from public.profiles;                -- own row (or all, if admin)
--   table public.saved_jobs;                       -- own bookmarks only
-- ============================================================================

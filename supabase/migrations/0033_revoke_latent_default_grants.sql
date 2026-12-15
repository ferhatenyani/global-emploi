-- ============================================================================
-- JobMarket — strip the latent Supabase-default grants that RLS does NOT cover.
-- Forward-only; applies cleanly on a live DB that already ran 0001–0032. Paste
-- into the Supabase SQL editor and run once. Idempotent (REVOKE is a no-op when
-- the privilege is already absent).
--
-- WHY (2026-07-03 RLS review, §4 hardening — both items are Low / latent)
--   Supabase's project bootstrap runs `alter default privileges ... grant all on
--   tables to anon, authenticated`, so every table this repo created inherited
--   the FULL privilege set for the two browser roles. RLS only governs
--   SELECT/INSERT/UPDATE/DELETE — and those ARE correctly scoped (anon has zero
--   DML; see the 2026-07-03 grant dump). But three inherited privileges are NOT
--   governed by RLS at all:
--     * TRUNCATE   — wipes a whole table, bypassing every row policy.
--     * TRIGGER    — lets the grantee attach a trigger to the table.
--     * REFERENCES — lets the grantee create FKs against the table's columns.
--   None are reachable through PostgREST (it exposes no TRUNCATE/DDL verb, and the
--   anon/authenticated roles have no direct SQL connection — the anon key only
--   speaks REST/GoTrue), so this is LATENT, not an exploitable hole today. We
--   revoke them anyway so the grant surface matches the actual need (the RLS-gated
--   DML the app uses) and so a FUTURE dynamic-SQL path can't turn TRUNCATE into a
--   one-request table wipe.
--
--   Second item: CREATE on schema `public`. All SECURITY DEFINER functions pin
--   `set search_path = public` and schema-qualify their objects, so the residual
--   risk is a browser role creating a shadowing operator/function in `public`.
--   Revoking CREATE from anon/authenticated closes that. (Newer Supabase projects
--   already revoke CREATE from the `public` role; this makes it explicit for the
--   two named roles and is a no-op if already absent.)
--
-- SCOPE
--   Only the five base tables that carry the default grants (jobs, domains,
--   profiles, saved_jobs, notifications). worker_state / ingestion_runs /
--   admin_audit_log already had `revoke all ... from anon, authenticated` in their
--   own migrations (0007/0012/0028), so they carry none of these. This does NOT
--   touch SELECT/INSERT/UPDATE/DELETE — the RLS-gated verbs the app relies on stay
--   exactly as granted by 0005/0010.
--
-- NOTE (future tables): a table created later by the `postgres` owner will
--   re-inherit the default `grant all`. Keep the repo's existing habit of adding
--   `revoke all on table <t> from anon, authenticated;` (then granting back only
--   what RLS needs) in that table's own migration — same pattern as 0012/0028.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Drop the three RLS-uncovered privileges from the browser roles on every
--    DML table. SELECT/INSERT/UPDATE/DELETE are intentionally NOT listed.
-- ----------------------------------------------------------------------------
revoke truncate, trigger, references on table
  public.jobs,
  public.domains,
  public.profiles,
  public.saved_jobs,
  public.notifications
from anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Remove object-creation rights in schema `public` from the browser roles
--    (backs the search_path=public pinning against definer object-shadowing).
-- ----------------------------------------------------------------------------
revoke create on schema public from anon, authenticated;

-- ============================================================================
-- Done. Verification:
--
--   -- (a) browser roles now hold only SELECT / DML on the DML tables, no
--   --     TRUNCATE/TRIGGER/REFERENCES:
--   select table_name, grantee,
--          string_agg(privilege_type, ',' order by privilege_type) as privs
--     from information_schema.role_table_grants
--    where table_schema = 'public'
--      and grantee in ('anon','authenticated')
--      and table_name in ('jobs','domains','profiles','saved_jobs','notifications')
--    group by 1, 2 order by 1, 2;
--   -- expect: no TRUNCATE / TRIGGER / REFERENCES in any row.
--
--   -- (b) neither browser role can create objects in public:
--   select has_schema_privilege('anon','public','CREATE')          as anon_create,
--          has_schema_privilege('authenticated','public','CREATE') as auth_create;
--   -- expect: f, f
-- ============================================================================

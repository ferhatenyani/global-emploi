-- ============================================================================
-- JobMarket — profiles.country + profiles.onboarding_completed_at
--
-- Paste into the Supabase SQL editor and run once, AFTER 0040_out_of_scope_country_gate.sql.
-- Idempotent: add-column-if-not-exists, do-blocks guard the constraint additions.
--
-- WHY
--   The web app is adding a mandatory setup-account flow after signup, and a
--   top-of-/jobs country selector seeded from the user's declared country.
--   Both are backed by two new columns on public.profiles:
--
--     1. country                  — CHAR(2), NULL until user picks in setup.
--                                   ISO 3166-1 alpha-2 (matches src/eligibility/vocab.ts).
--     2. onboarding_completed_at  — timestamptz, NULL until the user finishes
--                                   the setup flow (or was backfilled below).
--
-- SECURITY MODEL
--   * Both columns are user-editable. They carry no privilege — no promotion,
--     no cross-user reach. The existing profiles UPDATE policy (migration 0027)
--     already gates writes to auth.uid() = id AND status_of() = 'active', pins
--     role and status via SECURITY DEFINER helpers, and rejects everything else.
--     Adding user-mutable columns rides that policy unchanged; we do NOT pin
--     them in WITH CHECK (that would deny the user their own edits).
--   * country is validated by a CHECK constraint (NULL or exactly two uppercase
--     ASCII letters) so a compromised client cannot store junk that would
--     poison downstream filters. Regex-only shape check; membership in the ISO
--     set is enforced client-side against the curated COUNTRY_OPTIONS list
--     (the pipeline's vocab is the source of truth but we don't want to freeze
--     an FK against a table that doesn't exist).
--   * onboarding_completed_at has no CHECK — value is always set to now() by
--     the app on submit. A user setting it to an arbitrary timestamp is
--     harmless (worst case: they re-see or skip the onboarding).
--
-- BACKFILL
--   All existing rows are pre-marked onboarding_completed_at = now() IF they
--   have a domain_id set. Rationale: they've been actively using the app
--   before this migration and shouldn't be redirected to /onboarding on their
--   next visit. Fresh signups still get NULL via the handle_new_user trigger
--   (unchanged) and hit /onboarding as intended.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. country column. Default NULL — user picks in setup flow.
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists country char(2);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_country_check' and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_country_check
        check (country is null or country ~ '^[A-Z]{2}$');
  end if;
end $$;

-- Partial index — cheap country-facet counts for a future admin view without
-- paying the btree cost on the (very common) NULL side.
create index if not exists profiles_country_idx
  on public.profiles (country)
  where country is not null;

-- ----------------------------------------------------------------------------
-- 2. onboarding_completed_at. Default NULL for fresh signups; backfilled below.
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists onboarding_completed_at timestamptz;

-- Backfill: any existing profile that has already picked a domain has, in
-- effect, onboarded. Mark them so the new middleware gate doesn't punt them
-- to /onboarding on their next visit. Fresh signups (domain_id IS NULL) stay
-- NULL and will be redirected as intended.
update public.profiles
  set onboarding_completed_at = now()
  where onboarding_completed_at is null
    and domain_id is not null;

-- Partial index — the middleware's hot path is "is this user onboarded yet?"
-- keyed on id (which is the PK, always indexed), so this index is really for
-- admin queries filtering the NOT-YET-ONBOARDED cohort ("stuck at setup").
create index if not exists profiles_onboarding_pending_idx
  on public.profiles (id)
  where onboarding_completed_at is null;

-- ============================================================================
-- Done. Sanity checks (run signed in as a real user or an admin):
--
--   -- columns + check live:
--   select column_name, data_type, is_nullable
--     from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles'
--      and column_name in ('country', 'onboarding_completed_at');
--
--   -- constraint blocks junk:
--   update public.profiles set country = 'algeria' where id = auth.uid();
--   -- expect: ERROR — profiles_country_check violation.
--
--   update public.profiles set country = 'DZ' where id = auth.uid();
--   -- expect: 1 row updated.
--
--   -- backfill worked: no active users with a domain but pending onboarding
--   select count(*) from public.profiles
--    where domain_id is not null and onboarding_completed_at is null;
--   -- expect: 0.
-- ============================================================================

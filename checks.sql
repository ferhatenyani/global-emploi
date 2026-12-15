-- ============================================================================
-- JobMarket — runtime security-invariant verification
-- Purpose: confirm the state the migrations *claim* is actually live.
-- Run as any role that can read the catalog (postgres/service_role fine).
-- ============================================================================


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 1. RLS is ENABLED on every table that stores user data.
-- Expected: relrowsecurity = true for all 8 rows.
-- ────────────────────────────────────────────────────────────────────────────
select c.relname                as table_name,
       c.relrowsecurity         as rls_enabled,
       c.relforcerowsecurity    as rls_forced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relkind = 'r'
   and c.relname in ('jobs','domains','profiles','saved_jobs',
                     'notifications','worker_state','ingestion_runs',
                     'admin_audit_log')
 order by c.relname;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 2. Full policy dump. Read each USING / WITH CHECK expression.
-- Expected (highlights):
--   jobs         SELECT anon+authenticated: status='active' AND audience_verdict<>'ineligible'
--   profiles     SELECT authenticated: (id = auth.uid()) OR is_admin()
--   profiles     UPDATE authenticated USING (auth.uid()=id AND status_of(auth.uid())='active')
--                                     WITH CHECK (auth.uid()=id AND role=role_of(auth.uid()) AND status=status_of(auth.uid()))
--                -- NOTE: email is intentionally NOT pinned here (SECURITY.md F3).
--   saved_jobs   FOR ALL authenticated: user_id = auth.uid()
--   notifications SELECT authenticated: (user_id = auth.uid()) OR is_admin()
--   ingestion_runs / admin_audit_log SELECT authenticated: is_admin()
--   worker_state NO policies (deny-all under enabled RLS).
-- ────────────────────────────────────────────────────────────────────────────
select tablename,
       policyname,
       roles,
       cmd,
       qual        as using_expr,
       with_check  as with_check_expr
  from pg_policies
 where schemaname = 'public'
 order by tablename, cmd, policyname;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 3. worker_state has RLS enabled AND ZERO policies (deny-all shape).
-- Expected: one row, policy_count = 0.
-- ────────────────────────────────────────────────────────────────────────────
select c.relname,
       c.relrowsecurity,
       (select count(*) from pg_policies p
         where p.schemaname='public' and p.tablename=c.relname) as policy_count
  from pg_class c
  join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname='worker_state';


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 4. Every SECURITY DEFINER function in public: search_path pin,
--          volatility, and identity args.
-- Expected: prosecdef=true AND proconfig contains 'search_path=public'
--           for every row. Anything with proconfig NULL is a hole.
-- ────────────────────────────────────────────────────────────────────────────
select p.proname,
       pg_get_function_identity_arguments(p.oid)   as args,
       p.prosecdef                                 as security_definer,
       p.provolatile                               as volatility,   -- i=immutable, s=stable, v=volatile
       p.proconfig                                 as config        -- must contain search_path=public
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.prosecdef = true
 order by p.proname, args;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 5. Any DEFINER function *missing* the search_path pin. This is the
-- object-shadowing / privilege-escalation surface.
-- Expected: 0 rows.
-- ────────────────────────────────────────────────────────────────────────────
select p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname='public'
   and p.prosecdef = true
   and (p.proconfig is null
        or not exists (
             select 1 from unnest(p.proconfig) c
              where c ilike 'search_path=%public%'
        ));


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 6. F1 fix: exactly ONE overload each of set_user_role/set_user_status,
-- and it's the 3-arg (uuid, text, jsonb) audited version.
-- Expected: 2 rows, both args = 'uuid, text, jsonb'.
-- ────────────────────────────────────────────────────────────────────────────
select p.proname, pg_get_function_identity_arguments(p.oid) as args
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname='public'
   and p.proname in ('set_user_role','set_user_status')
 order by 1, 2;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 7. EXECUTE grants on every SECURITY DEFINER function.
-- Expected:
--   * Write RPCs (upsert_jobs, expire_missing_jobs, expire_stale_jobs,
--     prune_expired_jobs, prune_ineligible_jobs, recompute_audience_verdict,
--     log_notifications, record_ingestion_runs, store_summary,
--     match_new_jobs, db_now, get_worker_state)                → service_role only
--   * User RPCs (delete_my_account, mark_notification_read,
--     mark_all_notifications_read)                             → authenticated only
--   * Admin RPCs (set_user_role, set_user_status,
--     notification_stats)                                      → authenticated only (RPC body enforces is_admin())
--   * Helpers (is_admin, role_of, status_of)                   → authenticated + service_role
--   * log_admin_event                                          → NO authenticated grant (called only by DEFINER RPCs)
-- Any 'PUBLIC=X' in the ACL = a hole (should have been revoked).
-- ────────────────────────────────────────────────────────────────────────────
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.proacl                                  as acl
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname='public'
   and p.prosecdef = true
 order by p.proname, args;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 8. Table-level grants for anon / authenticated on the 5 DML tables.
-- Expected:
--   jobs          → SELECT only (both roles)
--   domains       → SELECT only (both roles)
--   profiles      → SELECT + UPDATE for authenticated; nothing for anon
--   saved_jobs    → SELECT+INSERT+UPDATE+DELETE for authenticated; nothing for anon
--   notifications → SELECT for authenticated; nothing for anon
-- NO TRUNCATE, TRIGGER, REFERENCES on any of them (0033).
-- ────────────────────────────────────────────────────────────────────────────
select grantee,
       table_name,
       string_agg(privilege_type, ',' order by privilege_type) as privileges
  from information_schema.role_table_grants
 where table_schema='public'
   and grantee in ('anon','authenticated')
   and table_name in ('jobs','domains','profiles','saved_jobs','notifications')
 group by grantee, table_name
 order by table_name, grantee;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 9. Schema-level grants: CREATE ON SCHEMA public must be REVOKED
-- from anon/authenticated (0033). Backs the search_path=public pin.
-- Expected: 0 rows.
-- ────────────────────────────────────────────────────────────────────────────
select r.rolname                                       as role,
       has_schema_privilege(r.rolname,'public','CREATE') as can_create
  from pg_roles r
 where r.rolname in ('anon','authenticated')
   and has_schema_privilege(r.rolname,'public','CREATE') = true;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 10. Per-role statement_timeout (§4 dashboard item).
-- Expected: anon = '3s', authenticated = '8s'. Empty rolconfig = Supabase default.
-- ────────────────────────────────────────────────────────────────────────────
select r.rolname, r.rolconfig
  from pg_roles r
 where r.rolname in ('anon','authenticated','service_role')
 order by r.rolname;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 11. pg_cron jobs. Expected at minimum: the nightly prune from 0006
-- (schedule '17 3 * * *').
-- If cron.job is missing/permission-denied, pg_cron is either not enabled or
-- your current role can't read it — check in the Supabase dashboard instead.
-- ────────────────────────────────────────────────────────────────────────────
select jobid, schedule, command, active, jobname
  from cron.job
 order by jobid;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 12. Proof that anon/authenticated cannot execute the WRITE RPCs.
-- Expected: has_function_privilege = FALSE for every row.
-- ────────────────────────────────────────────────────────────────────────────
with priv_rpcs(fn) as (values
  ('public.upsert_jobs(jsonb)'),
  ('public.expire_missing_jobs(text, text[])'),
  ('public.expire_stale_jobs(integer)'),
  ('public.prune_expired_jobs(integer)'),
  ('public.prune_ineligible_jobs(boolean)'),
  ('public.recompute_audience_verdict(text[], text[])'),
  ('public.log_notifications(jsonb)'),
  ('public.record_ingestion_runs(text, jsonb)'),
  ('public.match_new_jobs(timestamptz, timestamptz)'),
  ('public.log_admin_event(text, uuid, jsonb, jsonb, jsonb)')
), roles(r) as (values ('anon'), ('authenticated'))
select r, fn, has_function_privilege(r, fn, 'EXECUTE') as can_execute
  from priv_rpcs, roles
 order by fn, r;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 13. Confirm admin RPCs are executable by 'authenticated' (RPC body
-- enforces is_admin() inside, not the grant).
-- Expected: can_execute = TRUE for all rows.
-- ────────────────────────────────────────────────────────────────────────────
with admin_rpcs(fn) as (values
  ('public.set_user_role(uuid, text, jsonb)'),
  ('public.set_user_status(uuid, text, jsonb)'),
  ('public.notification_stats()')
)
select fn, has_function_privilege('authenticated', fn, 'EXECUTE') as can_execute
  from admin_rpcs;


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 14. Foreign-key ON DELETE CASCADE on profiles.id → auth.users.id
-- (the account-delete Route Handler relies on this to wipe the profile row).
-- Expected: one row, delete_action='c' (CASCADE).
-- ────────────────────────────────────────────────────────────────────────────
select conname,
       confdeltype                                     as delete_action,   -- 'c'=CASCADE, 'a'=NO ACTION, 'r'=RESTRICT
       pg_get_constraintdef(oid)                       as definition
  from pg_constraint
 where conrelid = 'public.profiles'::regclass
   and contype  = 'f'
   and pg_get_constraintdef(oid) ilike '%auth.users%';


-- ────────────────────────────────────────────────────────────────────────────
-- CHECK 15. handle_new_user trigger on auth.users (0002). Auto-creates the
-- profile row on signup — without it, every new signup has no profile and
-- the RLS `profiles UPDATE own` fails for legit users.
-- Expected: one row, tgenabled = 'O' (enabled origin).
-- ────────────────────────────────────────────────────────────────────────────
select tgname, tgrelid::regclass as target, tgenabled
  from pg_trigger
 where tgname = 'on_auth_user_created';


-- ============================================================================
-- Optional live behavior tests — session-bound. Skip if you don't want to
-- create test users. Run each in the SQL editor while impersonating a
-- specific role via `set local role`.
-- ============================================================================

-- 16a. As anon: can you read expired jobs? (Expected: 0 rows even if some exist.)
-- set local role anon;
-- select count(*) from public.jobs where status = 'expired';
-- reset role;

-- 16b. As anon: can you read audience_verdict='ineligible'?
-- set local role anon;
-- select count(*) from public.jobs where audience_verdict = 'ineligible';
-- reset role;

-- 16c. As authenticated (a specific test uid): can you SEE another user's profile?
-- set local role authenticated;
-- select set_config('request.jwt.claims', json_build_object('sub','<some-other-uuid>','role','authenticated')::text, true);
-- select count(*) from public.profiles where id <> '<some-other-uuid>';
-- reset role;

-- 16d. F3 demo — a signed-in user CAN update their own email via raw SQL
-- (this is the intentional gap; app never sends `email` in the patch).
-- Set jwt.sub to the target user's uid, then try:
-- update public.profiles set email = 'attacker@example.com' where id = auth.uid() returning email;
-- reset role;

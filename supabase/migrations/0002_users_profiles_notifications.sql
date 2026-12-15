-- ============================================================================
-- JobMarket — users, profiles, domains, saved jobs, and notification log.
--
-- Paste this whole file into the Supabase SQL editor and run it once,
-- AFTER 0001_init_jobs.sql. It replaces any earlier minimal `profiles` table
-- with the full schema needed by the user app, admin back-office, and the
-- WhatsApp/Email notification module described in the cahier des charges.
--
-- Re-running is safe ONLY if no real users exist yet: the top of the file
-- drops profiles/notifications/saved_jobs/domains. The `jobs` table from
-- 0001 is untouched.
--
-- Design notes:
--   * `domains` is a curated reference list (FR + EN labels + match keywords)
--     shown in the profile dropdown. Keywords drive the notification matcher
--     (OR'd against jobs.search).
--   * `profiles` is keyed on auth.users(id), auto-populated by the trigger
--     at the bottom. RLS lets a user read/update only their own row, but
--     admins (role='admin') can read every row.
--   * `saved_jobs` (bookmarks) is not in the cahier explicitly — included
--     because it costs nothing now and is the obvious next user feature.
--   * `notifications` is the send log used by the admin dashboard and by
--     the WhatsApp/Email module to dedupe (one user × one job × one channel).
--   * `is_admin()` is SECURITY DEFINER so RLS policies can check role without
--     triggering a recursive RLS check on profiles.
-- ============================================================================

-- Clean slate for the user-side tables (jobs table untouched).
drop trigger  if exists on_auth_user_created on auth.users;
drop function if exists public.handle_new_user();
drop table    if exists public.notifications cascade;
drop table    if exists public.saved_jobs    cascade;
drop table    if exists public.profiles      cascade;
drop table    if exists public.domains       cascade;

-- ----------------------------------------------------------------------------
-- 1. domains — curated list shown in the profile dropdown.
--    keywords[] is used by the notification matcher (OR'd against jobs.search).
-- ----------------------------------------------------------------------------
create table public.domains (
  id        uuid primary key default gen_random_uuid(),
  slug      text not null unique,
  label_fr  text not null,
  label_en  text not null,
  keywords  text[] not null default '{}'
);

insert into public.domains (slug, label_fr, label_en, keywords) values
  ('software-backend',   'Développement Backend',        'Software / Backend',          array['backend','api','node','python','java','golang','rust','django','spring','rails']),
  ('software-frontend',  'Développement Frontend',       'Software / Frontend',         array['frontend','react','vue','angular','svelte','nextjs','typescript','css','html']),
  ('software-fullstack', 'Développement Fullstack',      'Software / Fullstack',        array['fullstack','full-stack','full stack']),
  ('software-mobile',    'Développement Mobile',         'Software / Mobile',           array['mobile','ios','android','swift','kotlin','react native','flutter']),
  ('devops',             'DevOps / SRE / Cloud',         'DevOps / SRE / Cloud',        array['devops','sre','kubernetes','docker','aws','azure','gcp','terraform','ansible','ci/cd']),
  ('data-engineering',   'Data Engineering',             'Data Engineering',            array['data engineer','etl','spark','airflow','snowflake','dbt','kafka','bigquery']),
  ('data-science',       'Data Science / Analytics',     'Data Science / Analytics',    array['data scientist','analytics','statistics','sql','tableau','power bi']),
  ('ai-ml',              'Intelligence Artificielle / ML','AI / Machine Learning',      array['machine learning','ml','ai','deep learning','pytorch','tensorflow','nlp','llm']),
  ('security',           'Cybersécurité',                'Cybersecurity',               array['security','cybersecurity','pentest','soc','infosec','iam']),
  ('qa-test',            'QA / Test',                    'QA / Testing',                array['qa','quality assurance','test','sdet','cypress','selenium']),
  ('product',            'Product Management',           'Product Management',          array['product manager','pm','product owner','po','roadmap']),
  ('design-ux',          'Design UX / UI',               'UX / UI Design',              array['ux','ui','designer','figma','design system']),
  ('marketing',          'Marketing',                    'Marketing',                   array['marketing','seo','sea','growth','content','brand']),
  ('sales',              'Vente / Business Development', 'Sales / Business Development',array['sales','account executive','bdr','sdr','business development']),
  ('customer-success',   'Support / Customer Success',   'Customer Success / Support',  array['customer success','support','helpdesk']),
  ('hr',                 'Ressources Humaines',          'Human Resources',             array['hr','human resources','recruiter','talent','people ops']),
  ('finance',            'Finance / Comptabilité',       'Finance / Accounting',        array['finance','accounting','comptable','controller','cfo']),
  ('legal',              'Juridique',                    'Legal',                       array['legal','lawyer','juridique','compliance']),
  ('operations',         'Opérations / Logistique',      'Operations / Logistics',      array['operations','logistics','supply chain','warehouse']),
  ('project-management', 'Gestion de Projet',            'Project Management',          array['project manager','scrum master','agile','pmo']),
  ('healthcare',         'Santé / Médical',              'Healthcare / Medical',        array['nurse','doctor','medical','santé','infirmier']),
  ('education',          'Éducation / Formation',        'Education / Training',        array['teacher','professor','éducation','formation','trainer']),
  ('engineering-civil',  'Ingénierie / BTP',             'Civil / Mechanical Engineering',array['civil engineer','mechanical','btp','structural']),
  ('manufacturing',      'Industrie / Production',       'Manufacturing / Industrial',  array['manufacturing','industrial','production','assembly']),
  ('hospitality',        'Hôtellerie / Restauration',    'Hospitality / Food Service',  array['hospitality','restaurant','hotel','chef','barista']),
  ('retail',             'Vente / Retail',               'Retail',                      array['retail','cashier','vendeur','store manager']),
  ('transport',          'Transport / Conduite',         'Transport / Driving',         array['driver','transport','chauffeur','trucker','livraison']),
  ('construction',       'Construction / Artisanat',     'Construction / Trades',       array['construction','electrician','plumber','carpenter','maçon']),
  ('other',              'Autre',                        'Other',                       array[]::text[]);

create index domains_keywords_idx on public.domains using gin (keywords);

-- ----------------------------------------------------------------------------
-- 2. profiles — one row per auth.users, auto-created by trigger below.
-- ----------------------------------------------------------------------------
create table public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  full_name           text,
  email               text,
  domain_id           uuid references public.domains(id) on delete set null,
  preferred_locations text[] not null default '{}',   -- free-text cities/countries; matched ILIKE against jobs.city/country
  notify_email        boolean not null default false,
  notify_whatsapp     boolean not null default false,
  whatsapp_number     text,                            -- E.164 format expected (+213…)
  role                text not null default 'user',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint profiles_role_chk check (role in ('user', 'admin'))
);

create index profiles_domain_idx on public.profiles (domain_id);
create index profiles_role_idx   on public.profiles (role);

-- ----------------------------------------------------------------------------
-- 3. saved_jobs — bookmarks. fingerprint matches jobs.fingerprint.
-- ----------------------------------------------------------------------------
create table public.saved_jobs (
  user_id          uuid not null references auth.users(id) on delete cascade,
  job_fingerprint  text not null references public.jobs(fingerprint) on delete cascade,
  created_at       timestamptz not null default now(),
  primary key (user_id, job_fingerprint)
);

create index saved_jobs_user_idx on public.saved_jobs (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- 4. notifications — log of every WhatsApp/Email push. Drives admin dashboard.
-- ----------------------------------------------------------------------------
create table public.notifications (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  job_fingerprint  text not null references public.jobs(fingerprint) on delete cascade,
  channel          text not null,                   -- 'email' | 'whatsapp'
  status           text not null default 'pending', -- 'pending' | 'sent' | 'failed'
  error            text,
  sent_at          timestamptz,
  created_at       timestamptz not null default now(),

  constraint notifications_channel_chk check (channel in ('email', 'whatsapp')),
  constraint notifications_status_chk  check (status  in ('pending', 'sent', 'failed'))
);

create index notifications_user_idx       on public.notifications (user_id, created_at desc);
create index notifications_status_idx     on public.notifications (status) where status = 'pending';
create unique index notifications_dedup_idx
  on public.notifications (user_id, job_fingerprint, channel);  -- never notify the same user twice for the same job on the same channel

-- ----------------------------------------------------------------------------
-- 5. is_admin() helper — used by RLS policies below.
--    SECURITY DEFINER so policies can read profiles.role without triggering
--    a recursive RLS check.
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
     where id = auth.uid() and role = 'admin'
  );
$$;

-- ----------------------------------------------------------------------------
-- 6. Row Level Security
-- ----------------------------------------------------------------------------
alter table public.domains       enable row level security;
alter table public.profiles      enable row level security;
alter table public.saved_jobs    enable row level security;
alter table public.notifications enable row level security;

-- domains: everyone reads the list (needed for the dropdown).
create policy "anyone reads domains"
  on public.domains for select
  to anon, authenticated
  using (true);

-- profiles: user reads/updates own; admins read all.
create policy "users read own profile"
  on public.profiles for select
  to authenticated
  using (auth.uid() = id or public.is_admin());

create policy "users update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id and role = (select role from public.profiles where id = auth.uid()));
  -- prevents a user self-promoting to admin via the UPDATE policy.

create policy "admins read all profiles"
  on public.profiles for select
  to authenticated
  using (public.is_admin());

-- saved_jobs: each user manages their own bookmarks; admins read all.
create policy "users manage own bookmarks"
  on public.saved_jobs for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "admins read all bookmarks"
  on public.saved_jobs for select
  to authenticated
  using (public.is_admin());

-- notifications: user reads own; only service_role (pipeline) writes; admins read all.
create policy "users read own notifications"
  on public.notifications for select
  to authenticated
  using (auth.uid() = user_id);

create policy "admins read all notifications"
  on public.notifications for select
  to authenticated
  using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 7. Auto-create profile on signup.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 8. Lock down is_admin() so it's only callable by signed-in users.
-- ----------------------------------------------------------------------------
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;

-- ============================================================================
-- Done. Sanity checks:
--   select count(*) from public.domains;       -- expect 29
--   select count(*) from public.profiles;      -- expect 0 (until a user signs up)
--   table public.notifications;                -- empty
--
-- To promote yourself to admin after signing up via the app:
--   update public.profiles set role = 'admin' where id = '<your-auth-uuid>';
-- ============================================================================

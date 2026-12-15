-- ============================================================================
-- JobMarket — fix over-broad job→user matching in the email digest.
--
-- Paste into the Supabase SQL editor and run once, AFTER
-- 0024_notify_posting_recency_floor.sql (the current live match_new_jobs). This
-- migration is PURELY a data + function change: an idempotent UPDATE on the
-- `domains` seed rows plus a CREATE OR REPLACE of match_new_jobs. It adds NO
-- column and NO index — nothing that locks or rewrites the `jobs` table (the DB
-- is on the constrained free tier; a generated-column add would force a full
-- table rewrite + duplicate storage, which we explicitly avoid).
--
-- WHY
--   The digest matched a job to a user when ANY of the user's domain keywords hit
--   the job's `search` tsvector (title+company+category+description, config
--   'simple'). Two defects made that fire on wildly off-domain roles:
--
--     1. GENERIC SINGLE-WORD KEYWORDS. e.g. data-science seeded
--        {data scientist, analytics, statistics, sql, tableau, power bi}. The
--        bare tokens `analytics`/`statistics`/`sql`/`tableau`/`power bi` appear
--        in marketing / sales / support / comms / finance postings, so a
--        data-science user was emailed "Account Executive", "Lifecycle Marketing
--        Manager", "Copy Editor", "Head of Sales". Measured live 2026-07-02 with
--        the read-only diagnostic (npm run diagnose:notify-match): of one
--        data-science user's 480 current matches, 458 (95%) were driven ONLY by
--        those generic tokens. Leakage counts over the active window: analytics
--        465 jobs, sql 235, support 1424, growth 1195, operations 892, ai 1537.
--
--     2. MULTI-WORD KEYWORDS WERE AND-MATCHED, NOT PHRASE-MATCHED.
--        plainto_tsquery('simple','data scientist') => 'data' & 'scientist' at
--        ANY positions, so "…improving data quality. The scientist role…" matched.
--        Live deltas plainto→phraseto over the window: "data engineer" 414→11,
--        "product manager" 600→75, "business development" 870→125, "deep learning"
--        274→8, "design system" 326→21. The AND-only surplus is pure noise.
--
--     (A 'simple'-config false-friend compounds #1: French "tableau" = a chart/
--     board, so the BI keyword `tableau` matched French listings mentioning a
--     "tableau de bord". Dropping the bare token removes that too.)
--
-- WHAT THIS CHANGES (two things, nothing else)
--   A. CURATED KEYWORDS (idempotent UPDATE on public.domains). Every domain's
--      keyword list is re-seeded to DISCRIMINATING signals only: multi-word role/
--      skill phrases (safe now that we phrase-match) and specific proper-noun
--      technology/trade tokens. Bare cross-domain words and false-friends are
--      removed (analytics, statistics, sql, tableau, power bi, aws/azure/gcp, ml,
--      ai, soc, iam, pm, po, seo/sea/growth/content/brand-as-bare, support, hr,
--      talent, operations, production, agile, test, mobile, chef→"chef de
--      cuisine", driver→"delivery driver", formation, …). See the VALUES block.
--
--   B. PHRASE MATCH (match_new_jobs). plainto_tsquery → phraseto_tsquery so a
--      multi-word keyword requires adjacency. phraseto degrades exactly like
--      plainto on the inputs we feed it: empty/whitespace keywords are already
--      filtered by `btrim(k) <> ''`, and for a single-word keyword
--      phraseto_tsquery == plainto_tsquery (one lexeme, no <-> operator), so
--      specific single tokens (python, kubernetes, figma…) keep matching.
--
--   Matching STILL runs over the full `search` tsvector (title+company+category+
--   description) by deliberate design: narrowing it to the title would need a new
--   generated column / expression index on jobs = a table rewrite we refuse on
--   the free tier. Curated keywords + phrase adjacency remove the leak WITHOUT
--   touching the jobs table. If residual leakage is later found material, prefer a
--   title-scoped expression match or a ts_rank threshold — decide before adding
--   any column.
--
-- WHAT THIS DOES NOT CHANGE (byte-for-byte from 0024)
--   The RETURNS TABLE signature (incl. full_name from 0017) — so the worker's
--   match_new_jobs(p_since, p_cutoff) call is untouched, no app-code change. The
--   eligibility gate (audience_verdict <> 'ineligible', 0021), the 30-day
--   posted_date recency floor (0024), the location rule, and the status='sent'
--   dedup (0022) are all preserved verbatim. SECURITY DEFINER / stable /
--   set search_path = public unchanged. Grants re-applied at the end.
--
-- KNOBS
--   The keyword lists (below) are the tuning surface — add/remove discriminating
--   phrases per domain here; re-run the diagnostic to validate. There is no other
--   knob; the recency floor's `interval '30 days'` still lives in 0024's body and
--   is re-stated below.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- A. Curate domain keywords. Idempotent: re-running sets the same arrays.
--    Discriminating phrases + specific tech/trade tokens only; bare generic
--    cross-domain words and false-friends removed.
-- ----------------------------------------------------------------------------
update public.domains d
   set keywords = v.keywords
  from (values
    ('software-backend',   array['backend engineer','backend developer','python','java','golang','rust','django','spring boot','ruby on rails','node.js']),
    ('software-frontend',  array['frontend engineer','frontend developer','react','vue.js','angular','svelte','next.js','typescript','tailwind']),
    ('software-fullstack', array['fullstack','full-stack','full stack developer','full stack engineer']),
    ('software-mobile',    array['ios developer','android developer','mobile developer','swift','kotlin','react native','flutter']),
    ('devops',             array['devops','sre','site reliability','platform engineer','kubernetes','docker','terraform','ansible','ci/cd']),
    ('data-engineering',   array['data engineer','data pipeline','etl','apache spark','airflow','snowflake','dbt','kafka','bigquery']),
    ('data-science',       array['data scientist','data analyst','machine learning','statistical modeling','predictive modeling','data mining']),
    ('ai-ml',              array['machine learning','deep learning','pytorch','tensorflow','nlp','llm','large language model','computer vision']),
    ('security',           array['cybersecurity','penetration testing','pentest','infosec','security engineer','application security','soc analyst']),
    ('qa-test',            array['qa engineer','quality assurance','test automation','automation tester','sdet','cypress','selenium']),
    ('product',            array['product manager','product owner','product management','technical product manager','group product manager']),
    ('design-ux',          array['ux designer','ui designer','product designer','user experience','interaction designer','figma','design system']),
    ('marketing',          array['marketing manager','digital marketing','content marketing','growth marketing','brand manager','marketing specialist','seo']),
    ('sales',              array['account executive','business development','sales representative','sales manager','sales development','sdr','bdr']),
    ('customer-success',   array['customer success','customer support','technical support','help desk','customer success manager']),
    ('hr',                 array['human resources','talent acquisition','people operations','recruiter','hr manager','hr business partner']),
    ('finance',            array['finance manager','financial analyst','financial controller','accounting','comptable','controller','cfo']),
    ('legal',              array['lawyer','attorney','legal counsel','paralegal','compliance officer','juridique']),
    ('operations',         array['operations manager','operations coordinator','logistics','supply chain','warehouse']),
    ('project-management', array['project manager','program manager','delivery manager','scrum master','agile coach','pmo']),
    ('healthcare',         array['registered nurse','nurse','doctor','physician','medical','infirmier','santé']),
    ('education',          array['teacher','professor','instructor','tutor','enseignant','formateur','éducation']),
    ('engineering-civil',  array['civil engineer','mechanical engineer','structural engineer','génie civil','btp']),
    ('manufacturing',      array['manufacturing engineer','industrial engineer','production manager','manufacturing','assembly line']),
    ('hospitality',        array['hospitality','restaurant','hotel','chef de cuisine','barista','sommelier','waiter']),
    ('retail',             array['retail','cashier','vendeur','store manager','sales associate','retail manager']),
    ('transport',          array['delivery driver','truck driver','chauffeur','trucker','livraison','transport']),
    ('construction',       array['construction','electrician','plumber','carpenter','maçon','plombier','menuisier'])
  ) as v(slug, keywords)
 where d.slug = v.slug;
-- Note: the 'other' domain intentionally keeps its empty keyword list (matches
-- nothing) — it is unchanged.

-- ----------------------------------------------------------------------------
-- B. match_new_jobs — phrase-match multi-word keywords. Identical to the
--    0024 definition EXCEPT plainto_tsquery → phraseto_tsquery in the keyword
--    clause. Every other clause is preserved verbatim.
-- ----------------------------------------------------------------------------
create or replace function public.match_new_jobs(p_since timestamptz, p_cutoff timestamptz)
returns table (
  user_id         uuid,
  email           text,
  full_name       text,
  job_fingerprint text,
  title           text,
  company         text,
  city            text,
  country         text,
  is_remote       text,
  source_name     text,
  source_url      text,
  posted_date     timestamptz,
  first_seen_at   timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    p.id            as user_id,
    p.email,
    p.full_name,
    j.fingerprint   as job_fingerprint,
    j.title, j.company, j.city, j.country, j.is_remote,
    j.source_name, j.source_url, j.posted_date, j.first_seen_at
  from public.profiles p
  join public.domains  d on d.id = p.domain_id
  join public.jobs     j
    on j.status = 'active'
   and j.first_seen_at >= p_since
   and j.first_seen_at <  p_cutoff
   -- eligibility gate (0021): never email a confirmed-out-of-scope job.
   and j.audience_verdict <> 'ineligible'
   -- posting-recency floor (0024): only alert on jobs whose POSTING is recent, not
   -- just newly-ingested. NULL posted_date falls back to the first_seen_at window.
   and (j.posted_date is null or j.posted_date >= p_cutoff - interval '30 days')
  where p.notify_email = true
    and p.email is not null
    -- keyword hit — PHRASE-matched now (0031): phraseto_tsquery requires the
    -- keyword's lexemes to be ADJACENT ("data scientist" no longer matches "data …
    -- scientist" apart). For a single-word keyword phraseto == plainto, so
    -- specific tokens (python, kubernetes, figma…) still match. Empty keywords are
    -- filtered by btrim(k) <> '' (phraseto('') yields an empty query → no match).
    and exists (
          select 1 from unnest(d.keywords) k
          where btrim(k) <> ''
            and j.search @@ phraseto_tsquery('simple', k)
        )
    -- location rule (empty preference => no filter; remote always passes)
    and (
          cardinality(p.preferred_locations) = 0
          or j.is_remote = 'remote'
          or exists (
               select 1 from unnest(p.preferred_locations) loc
               where btrim(loc) <> ''
                 and (j.city ilike '%' || loc || '%' or j.country ilike '%' || loc || '%')
             )
        )
    -- dedup safety net (0022): suppress a (user, job) pair only when already SENT.
    and not exists (
          select 1 from public.notifications n
          where n.user_id = p.id
            and n.job_fingerprint = j.fingerprint
            and n.channel = 'email'
            and n.status = 'sent'
        )
  order by p.id, j.first_seen_at desc
$$;

revoke all    on function public.match_new_jobs(timestamptz, timestamptz) from public;
grant execute on function public.match_new_jobs(timestamptz, timestamptz) to service_role;

-- ============================================================================
-- Done. Dry preview — compare the match count before/after applying this file
-- (run the SELECT once before pasting the file, once after):
--   select count(*) from public.match_new_jobs(
--     coalesce(public.get_worker_state('notify_email'), now() - interval '1 day'),
--     public.db_now()
--   );
-- Measured live 2026-07-02 with npm run diagnose:notify-match: a data-science
-- user's 480 window matches were 95% generic-token false positives; curated
-- keywords + phrase matching drop those out.
-- ============================================================================

/**
 * READ-ONLY diagnostic for the email-digest matcher (ARCHITECTURE.md §9).
 *
 *   npm run diagnose:notify-match
 *
 * Purpose (Step 1 of the "over-broad matching" fix): show, for the CURRENT match
 * window, every (user, job) pair match_new_jobs() would emit AND which specific
 * domain keyword(s) caused each hit — then flag each hit as a "discriminating"
 * field signal or a bare "generic" cross-domain token, and count how many current
 * matches are driven ONLY by generic tokens (the false positives in the bug
 * report: a data-science user emailed "internal communications specialist" etc.).
 *
 * It also demonstrates the structural defects on live data:
 *   • generic-token leakage — each generic token, how many active-window jobs it
 *     hits, with sample (off-domain) titles.
 *   • plainto vs phraseto — multi-word keywords AND-matched (any position) vs
 *     phrase-matched (adjacency), the delta being pure AND-only false hits.
 *
 * ACCESS MODEL (this repo is deliberately RPC-pure — see CLAUDE.md): the
 * service-role DB role has NO table-level SELECT (writes go through SECURITY
 * DEFINER RPCs only). So this diagnostic reads the jobs/domains tables with the
 * ANON key (RLS: anon may SELECT active jobs + the public domains list) and calls
 * match_new_jobs / db_now / get_worker_state with the SERVICE-ROLE key. `profiles`
 * is unreadable by either key (per-user RLS), so keyword attribution is done
 * against the `domains` table: a matched job is tested against every domain's
 * keywords, so we can name the keyword(s) that fired without the user row.
 *
 * STRICTLY READ-ONLY: no writes, no schema change, no email, watermark untouched.
 *
 * Knobs (env):
 *   DIAG_LOOKBACK_DAYS  widen the window to now()-N days (default: real watermark;
 *                       auto-widens to 30 days if the real window has 0 matches).
 *   DIAG_SAMPLE         sample titles per leakage probe (default 5).
 */
import { config } from '../config';
import { bootstrapNet } from '../util/net';
import { createLogger } from '../util/logger';
import { createRpcClient } from '../util/supabaseRpc';
import { requestWithRetry } from '../util/http';
import type { MatchRow } from '../notify/types';

const log = createLogger('diagnose:notify-match');

/**
 * The bare, cross-domain tokens this fix removes from the domain keyword lists,
 * keyed by domain slug. Single words (or noisy BI product names) that appear
 * across marketing / sales / comms / support postings, so NOT a reliable field
 * signal. A matched pair whose ONLY hitting keywords are in this set is a false
 * positive under the fix. MUST stay in sync with migration 0031's UPDATEs.
 */
const GENERIC_TOKENS: Record<string, string[]> = {
  'data-science': ['analytics', 'statistics', 'sql', 'tableau', 'power bi'],
  devops: ['aws', 'azure', 'gcp'],
  'ai-ml': ['ml', 'ai'],
  security: ['soc', 'iam'],
  product: ['pm', 'po'],
  marketing: ['seo', 'sea', 'growth', 'content', 'brand'],
  'customer-success': ['support'],
  hr: ['hr'],
  operations: ['operations'],
  manufacturing: ['production'],
};
/** Flat set of every token considered generic (globally, across domains). */
const GENERIC_SET = new Set(Object.values(GENERIC_TOKENS).flat());

/**
 * The AFTER-FIX curated keyword lists — MUST stay byte-identical to migration
 * 0031's UPDATE. Used only by the read-only "after" simulation below: a matched
 * pair SURVIVES the fix iff the job phrase-matches (phraseto) any keyword of its
 * user's domain here. Lets us print before/after WITHOUT mutating production.
 */
const CURATED_KEYWORDS: Record<string, string[]> = {
  'software-backend': ['backend engineer', 'backend developer', 'python', 'java', 'golang', 'rust', 'django', 'spring boot', 'ruby on rails', 'node.js'],
  'software-frontend': ['frontend engineer', 'frontend developer', 'react', 'vue.js', 'angular', 'svelte', 'next.js', 'typescript', 'tailwind'],
  'software-fullstack': ['fullstack', 'full-stack', 'full stack developer', 'full stack engineer'],
  'software-mobile': ['ios developer', 'android developer', 'mobile developer', 'swift', 'kotlin', 'react native', 'flutter'],
  devops: ['devops', 'sre', 'site reliability', 'platform engineer', 'kubernetes', 'docker', 'terraform', 'ansible', 'ci/cd'],
  'data-engineering': ['data engineer', 'data pipeline', 'etl', 'apache spark', 'airflow', 'snowflake', 'dbt', 'kafka', 'bigquery'],
  'data-science': ['data scientist', 'data analyst', 'machine learning', 'statistical modeling', 'predictive modeling', 'data mining'],
  'ai-ml': ['machine learning', 'deep learning', 'pytorch', 'tensorflow', 'nlp', 'llm', 'large language model', 'computer vision'],
  security: ['cybersecurity', 'penetration testing', 'pentest', 'infosec', 'security engineer', 'application security', 'soc analyst'],
  'qa-test': ['qa engineer', 'quality assurance', 'test automation', 'automation tester', 'sdet', 'cypress', 'selenium'],
  product: ['product manager', 'product owner', 'product management', 'technical product manager', 'group product manager'],
  'design-ux': ['ux designer', 'ui designer', 'product designer', 'user experience', 'interaction designer', 'figma', 'design system'],
  marketing: ['marketing manager', 'digital marketing', 'content marketing', 'growth marketing', 'brand manager', 'marketing specialist', 'seo'],
  sales: ['account executive', 'business development', 'sales representative', 'sales manager', 'sales development', 'sdr', 'bdr'],
  'customer-success': ['customer success', 'customer support', 'technical support', 'help desk', 'customer success manager'],
  hr: ['human resources', 'talent acquisition', 'people operations', 'recruiter', 'hr manager', 'hr business partner'],
  finance: ['finance manager', 'financial analyst', 'financial controller', 'accounting', 'comptable', 'controller', 'cfo'],
  legal: ['lawyer', 'attorney', 'legal counsel', 'paralegal', 'compliance officer', 'juridique'],
  operations: ['operations manager', 'operations coordinator', 'logistics', 'supply chain', 'warehouse'],
  'project-management': ['project manager', 'program manager', 'delivery manager', 'scrum master', 'agile coach', 'pmo'],
  healthcare: ['registered nurse', 'nurse', 'doctor', 'physician', 'medical', 'infirmier', 'santé'],
  education: ['teacher', 'professor', 'instructor', 'tutor', 'enseignant', 'formateur', 'éducation'],
  'engineering-civil': ['civil engineer', 'mechanical engineer', 'structural engineer', 'génie civil', 'btp'],
  manufacturing: ['manufacturing engineer', 'industrial engineer', 'production manager', 'manufacturing', 'assembly line'],
  hospitality: ['hospitality', 'restaurant', 'hotel', 'chef de cuisine', 'barista', 'sommelier', 'waiter'],
  retail: ['retail', 'cashier', 'vendeur', 'store manager', 'sales associate', 'retail manager'],
  transport: ['delivery driver', 'truck driver', 'chauffeur', 'trucker', 'livraison', 'transport'],
  construction: ['construction', 'electrician', 'plumber', 'carpenter', 'maçon', 'plombier', 'menuisier'],
};

interface DomainRow {
  slug: string;
  keywords: string[];
}

function anonAuth(): { url: string; headers: Record<string, string> } {
  const url = `${(config.store.supabaseUrl ?? '').replace(/\/+$/, '')}/rest/v1`;
  const key = process.env.SUPABASE_ANON_KEY ?? '';
  if (!key) throw new Error('diagnostic needs SUPABASE_ANON_KEY for table reads (service_role has no table SELECT here).');
  return {
    url,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
  };
}

/** Plain PostgREST GET with the anon key → parsed JSON array. Read-only. */
async function get<T>(path: string, query: Record<string, string>): Promise<T[]> {
  const { url, headers } = anonAuth();
  const qs = new URLSearchParams(query).toString();
  const res = await requestWithRetry(`${url}/${path}?${qs}`, { method: 'GET', headers, logger: log });
  const text = await res.text();
  return (text ? JSON.parse(text) : []) as T[];
}

/** Count rows via PostgREST `select=count`. */
async function countRows(path: string, query: Record<string, string> = {}): Promise<number> {
  const rows = await get<{ count: number }>(path, { ...query, select: 'count' });
  return rows[0]?.count ?? 0;
}

function isGeneric(keyword: string): boolean {
  return GENERIC_SET.has(keyword.toLowerCase());
}

/** Split an array into fixed-size chunks (bounds `in.(…)` URL length). */
function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function main(): Promise<void> {
  if (config.store.kind !== 'supabase') {
    throw new Error(`diagnostic requires JOB_STORE=supabase; got '${config.store.kind}'.`);
  }
  const client = createRpcClient({
    url: config.store.supabaseUrl ?? '',
    serviceRoleKey: config.store.supabaseServiceRoleKey ?? '',
    logger: log,
  });

  // ── 0. Corpus size ─────────────────────────────────────────────────────────
  const activeJobs = await countRows('jobs'); // anon RLS => active rows only
  log.info(`jobs table (active, anon-visible): ${activeJobs} row(s)`);

  // ── 1. Resolve the window exactly like the worker does ─────────────────────
  const cutoff = await client.rpc<string>('db_now');
  const stored = await client.rpc<string | null>('get_worker_state', { p_key: 'notify_email' });
  let since =
    stored ?? new Date(Date.parse(cutoff) - config.notify.coldStartLookbackDays * 86_400_000).toISOString();
  const lookbackEnv = Number(process.env.DIAG_LOOKBACK_DAYS);
  const explicitWiden = Number.isFinite(lookbackEnv) && lookbackEnv > 0;
  if (explicitWiden) {
    since = new Date(Date.parse(cutoff) - lookbackEnv * 86_400_000).toISOString();
    log.warn(`DIAG_LOOKBACK_DAYS=${lookbackEnv} → widened window since=${since}`);
  }
  log.info(`window: first_seen_at in [${since}, ${cutoff})${stored ? '' : ' (cold start)'}`);

  // ── 2. Current authoritative matches (real dedup + all gates applied) ──────
  let matches = await client.rpc<MatchRow[]>('match_new_jobs', { p_since: since, p_cutoff: cutoff });
  if (matches.length === 0 && !explicitWiden) {
    since = new Date(Date.parse(cutoff) - 30 * 86_400_000).toISOString();
    log.warn(`real window empty — auto-widening to 30 days for evidence: since=${since}`);
    matches = await client.rpc<MatchRow[]>('match_new_jobs', { p_since: since, p_cutoff: cutoff });
  }
  log.info(`match_new_jobs → ${matches.length} (user, job) pair(s)`);

  // ── 3. Attribute each matched pair to the keyword(s) that hit it ───────────
  // profiles is unreadable, so test each matched job against EVERY domain keyword
  // with plainto_tsquery('simple', k) — the exact predicate match_new_jobs uses —
  // via PostgREST's `plfts` operator. Invert the loop: one query per distinct
  // keyword over all matched fingerprints (≈|keywords| requests, not pairs×kw).
  const domains = await get<DomainRow>('domains', { select: 'slug,keywords' });
  const allKeywords = [
    ...new Set(domains.flatMap((d) => d.keywords).map((k) => k.trim()).filter((k) => k !== '')),
  ];
  const matchedFps = [...new Set(matches.map((m) => m.job_fingerprint))];
  const hitsByFp = new Map<string, Set<string>>(matchedFps.map((fp) => [fp, new Set<string>()]));

  if (matchedFps.length > 0) {
    for (const k of allKeywords) {
      for (const batch of chunk(matchedFps, 60)) {
        const rows = await get<{ fingerprint: string }>('jobs', {
          select: 'fingerprint',
          fingerprint: `in.(${batch.join(',')})`,
          search: `plfts(simple).${k}`,
        });
        for (const r of rows) hitsByFp.get(r.fingerprint)?.add(k);
      }
    }
  }

  // Infer each user's domain WITHOUT reading profiles: match_new_jobs requires,
  // for every emitted pair, that ≥1 of the user's-domain keywords hit the job — so
  // the user's domain must cover 100% of their matched fingerprints. Among the
  // domains that do, pick the tightest (fewest hits contributed over the set): a
  // broader domain would also over-match jobs this user did NOT receive.
  const kwByDomain = new Map(domains.map((d) => [d.slug, d.keywords.map((k) => k.trim()).filter(Boolean)]));
  const byUser = new Map<string, MatchRow[]>();
  for (const m of matches) (byUser.get(m.user_id) ?? byUser.set(m.user_id, []).get(m.user_id)!).push(m);

  function inferDomain(userMatches: MatchRow[]): string | null {
    const fps = [...new Set(userMatches.map((m) => m.job_fingerprint))];
    let best: { slug: string; contributed: number } | null = null;
    for (const [slug, kws] of kwByDomain) {
      if (kws.length === 0) continue;
      const set = new Set(kws.map((k) => k.toLowerCase()));
      let covered = 0;
      let contributed = 0;
      for (const fp of fps) {
        const hits = hitsByFp.get(fp) ?? new Set<string>();
        const inD = [...hits].filter((h) => set.has(h.toLowerCase()));
        if (inD.length > 0) covered++;
        contributed += inD.length;
      }
      if (covered === fps.length && (best === null || contributed < best.contributed)) {
        best = { slug, contributed };
      }
    }
    return best?.slug ?? null;
  }

  let totalGenericOnly = 0;
  let totalAfter = 0;
  log.info('── matched pairs by user (DROP = only the user-domain generic tokens hit → removed by the fix) ──');
  for (const [userId, ums] of byUser) {
    const slug = inferDomain(ums);
    const domainKw = new Set((slug ? kwByDomain.get(slug) ?? [] : []).map((k) => k.toLowerCase()));
    const email = ums[0]!.email;
    log.info(`  user ${email} — inferred domain: ${slug ?? '??'} — ${ums.length} match(es)`);
    let userGenericOnly = 0;
    for (const m of ums) {
      const hits = [...(hitsByFp.get(m.job_fingerprint) ?? [])];
      // Attribute ONLY against THIS user's domain keywords (the real matcher only
      // ORs the user-domain keyword list).
      const domainHits = hits.filter((h) => domainKw.has(h.toLowerCase()));
      const discriminating = domainHits.filter((k) => !isGeneric(k));
      const genericDriven = discriminating.length === 0 && domainHits.some((k) => isGeneric(k));
      if (genericDriven) userGenericOnly++;
      log.info(
        `    ${genericDriven ? 'DROP ' : 'keep '}“${m.title}” [${m.source_name}]  ` +
          `domain-hits: ${domainHits.map((k) => (isGeneric(k) ? `${k}⚠︎` : k)).join(', ') || '(none)'}`,
      );
    }
    totalGenericOnly += userGenericOnly;
    log.info(`    → ${userGenericOnly}/${ums.length} of ${email}'s matches are generic-only false positives`);

    // AFTER-FIX simulation (read-only): of THIS user's current matched jobs, how
    // many still match under migration 0031's curated list + phraseto adjacency?
    // A pair survives iff the job phrase-matches any curated keyword of its domain.
    const curated = (slug ? CURATED_KEYWORDS[slug] ?? [] : []).filter((k) => k.trim() !== '');
    const userFps = [...new Set(ums.map((m) => m.job_fingerprint))];
    const survivors = new Set<string>();
    if (curated.length > 0 && userFps.length > 0) {
      for (const k of curated) {
        for (const batch of chunk(userFps, 60)) {
          const rows = await get<{ fingerprint: string }>('jobs', {
            select: 'fingerprint',
            fingerprint: `in.(${batch.join(',')})`,
            search: `phfts(simple).${k}`, // phraseto_tsquery — the fix's operator
          });
          for (const r of rows) survivors.add(r.fingerprint);
        }
      }
    }
    const survivingPairs = ums.filter((m) => survivors.has(m.job_fingerprint)).length;
    totalAfter += survivingPairs;
    log.info(
      `    AFTER FIX (curated + phraseto): ${survivingPairs}/${ums.length} of ${email}'s matches survive ` +
        `(${ums.length - survivingPairs} dropped)`,
    );
  }
  log.info(
    `SUMMARY: ${matches.length} current match(es) across ${byUser.size} user(s); ` +
      `${totalGenericOnly} DRIVEN ONLY by the user's-domain generic tokens (false positives the fix removes).`,
  );
  log.info(
    `BEFORE/AFTER: ${matches.length} matches → ${totalAfter} survive the fix ` +
      `(${matches.length - totalAfter} dropped, ${((1 - totalAfter / Math.max(1, matches.length)) * 100).toFixed(0)}% reduction). ` +
      `Note: the AFTER set may ALSO gain a few precise new matches (e.g. "data analyst") not counted here, since this only re-tests the current cohort.`,
  );

  // ── 4. Leakage probe: each generic token, how many ACTIVE window jobs it hits,
  //       with sample titles — proves the token is cross-domain on live data. ──
  const sample = Number(process.env.DIAG_SAMPLE) || 5;
  const floor = new Date(Date.parse(cutoff) - 30 * 86_400_000).toISOString();
  const windowFilter: Record<string, string> = {
    first_seen_at: `gte.${since}`,
    audience_verdict: 'neq.ineligible',
    or: `(posted_date.is.null,posted_date.gte.${floor})`,
  };
  log.info('── generic-token leakage over the active window (title samples) ──');
  for (const tok of GENERIC_SET) {
    const rows = await get<{ title: string }>('jobs', {
      ...windowFilter,
      select: 'title',
      search: `plfts(simple).${tok}`,
      limit: String(sample),
    });
    const total = await countRows('jobs', { ...windowFilter, search: `plfts(simple).${tok}` });
    log.info(`  "${tok}" → ${total} active window job(s); e.g. ${rows.map((r) => `“${r.title}”`).join(' | ')}`);
  }

  // ── 5. plainto vs phraseto for the multi-word keywords we KEEP — proves the
  //       AND-vs-adjacency defect shrinks the set with no schema change. ──────
  log.info('── multi-word keyword: plainto (AND, any position) vs phraseto (adjacency) ──');
  for (const d of domains) {
    for (const k of d.keywords) {
      if (!k.includes(' ') && !k.includes('-')) continue; // multi-word only
      if (isGeneric(k)) continue; // dropped anyway
      const pl = await countRows('jobs', { ...windowFilter, search: `plfts(simple).${k}` });
      const ph = await countRows('jobs', { ...windowFilter, search: `phfts(simple).${k}` });
      if (pl !== ph) {
        log.info(`  [${d.slug}] "${k}": plainto=${pl}  phraseto=${ph}  (Δ ${pl - ph} AND-only false hits)`);
      }
    }
  }

  log.warn('read-only diagnostic complete — nothing sent, nothing written, watermark untouched.');
}

bootstrapNet();
main().catch((err) => {
  log.error('diagnostic failed', err);
  process.exit(1);
});

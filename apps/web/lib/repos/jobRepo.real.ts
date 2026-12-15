import type {
  ContractType,
  JobFilters,
  JobSort,
  JobView,
  Pagination,
  RegionToken,
  RemoteType,
  SourceName,
  StoredJob,
  VisaStatus,
} from '@jobmarket/types';
import type { JobRepo } from '@jobmarket/mock';
import { createClient } from '@/lib/supabase/client';
import { capLen, capList, escapeOrToken, FILTER_LIMITS, safeNumberLiteral } from './_postgrest';

// Shape of a row coming back from `public.jobs`. Mirrors migration 0001 + 0009.
interface JobRow {
  fingerprint: string;
  source_name: SourceName;
  source_external_id: string;
  title: string;
  company: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  lat: number | null;
  lng: number | null;
  contract_type: ContractType | null;
  is_remote: RemoteType | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  salary_period: StoredJob['salary_period'];
  category: string | null;
  language: string | null;
  posted_date: string | null;
  source_url: string | null;
  description: string | null;
  status: 'active' | 'expired';
  first_seen_at: string;
  last_seen_at: string;
  expired_at: string | null;
  elig_worldwide: boolean | null;
  elig_regions: string[] | null;
  elig_countries: string[] | null;
  elig_timezones: number[] | null;
  elig_visa: VisaStatus | null;
  elig_raw: string | null;
}

const SELECT_COLS =
  'fingerprint,source_name,source_external_id,title,company,city,region,country,lat,lng,' +
  'contract_type,is_remote,salary_min,salary_max,salary_currency,salary_period,category,language,' +
  'posted_date,source_url,description,status,first_seen_at,last_seen_at,expired_at,' +
  'elig_worldwide,elig_regions,elig_countries,elig_timezones,elig_visa,elig_raw';

function toJobView(row: JobRow): JobView {
  const job: StoredJob = {
    title: row.title,
    company: row.company,
    location: {
      city: row.city,
      region: row.region,
      country: row.country,
      lat: row.lat,
      lng: row.lng,
    },
    contract_type: row.contract_type,
    is_remote: row.is_remote,
    eligibility: {
      worldwide: row.elig_worldwide ?? false,
      regions: (row.elig_regions ?? []) as RegionToken[],
      countries: row.elig_countries ?? [],
      timezones: row.elig_timezones,
      visa: row.elig_visa,
      raw: row.elig_raw,
    },
    salary_min: row.salary_min,
    salary_max: row.salary_max,
    salary_currency: row.salary_currency,
    salary_period: row.salary_period,
    category: row.category,
    language: row.language,
    posted_date: row.posted_date,
    source_name: row.source_name,
    source_external_id: row.source_external_id,
    source_url: row.source_url,
    description: row.description,
    // raw_json is intentionally not persisted to Supabase (free-tier size).
    // The pipeline's local store keeps it; the UI never reads it on this path.
    raw_json: null,
    fingerprint: row.fingerprint,
    first_seen_at: row.first_seen_at,
    last_seen_at: row.last_seen_at,
    status: row.status,
    expired_at: row.expired_at,
  };
  return { ...job, id: row.fingerprint };
}

type QueryBuilder = ReturnType<ReturnType<typeof createClient>['from']>;

function applyFilters(q: any, filters: JobFilters | undefined) {
  if (!filters) return q;

  // DDoS defense: cap every user-controlled dimension before it reaches
  // PostgREST — length on strings, cardinality on arrays. See FILTER_LIMITS.
  // Full-text search via the generated `search` tsvector column.
  if (filters.query) {
    const trimmed = capLen(filters.query, FILTER_LIMITS.QUERY_MAX_CHARS);
    q = q.textSearch('search', trimmed, { type: 'websearch', config: 'simple' });
  }
  if (filters.locations && filters.locations.length > 0) {
    // OR across city/region for each token; tokens are AND-ed by repeated .or().
    // escapeOrToken neutralises PostgREST .or() grammar metacharacters in user
    // input (% and ,) before interpolation — see _postgrest.ts for the why.
    const locs = capList(filters.locations, FILTER_LIMITS.ARRAY_MAX_ITEMS);
    const ors = locs
      .flatMap((loc) => {
        const esc = escapeOrToken(capLen(loc, FILTER_LIMITS.LOCATION_MAX_CHARS));
        if (!esc) return [];
        return [`city.ilike.%${esc}%`, `region.ilike.%${esc}%`];
      })
      .join(',');
    if (ors) q = q.or(ors);
  }
  if (filters.countries && filters.countries.length > 0) {
    q = q.in('country', capList(filters.countries, FILTER_LIMITS.ARRAY_MAX_ITEMS));
  }
  if (filters.contractTypes && filters.contractTypes.length > 0) {
    q = q.in('contract_type', capList(filters.contractTypes, FILTER_LIMITS.ARRAY_MAX_ITEMS));
  }
  if (filters.isRemote && filters.isRemote.length > 0) {
    q = q.in('is_remote', capList(filters.isRemote, FILTER_LIMITS.ARRAY_MAX_ITEMS));
  }
  if (filters.salaryMin != null) {
    // Confirm a real finite number reached the repo before splicing into the
    // .or() grammar. Bad URL params turn into NaN/Infinity here — safeNumberLiteral
    // returns null and the predicate is skipped cleanly. See _postgrest.ts.
    const lit = safeNumberLiteral(filters.salaryMin);
    if (lit !== null) {
      // Match if either salary_min or salary_max clears the floor (mock semantics).
      q = q.or(`salary_min.gte.${lit},salary_max.gte.${lit}`);
    }
  }
  if (filters.salaryMax != null) {
    const lit = safeNumberLiteral(filters.salaryMax);
    if (lit !== null) {
      q = q.or(`salary_max.lte.${lit},salary_min.lte.${lit}`);
    }
  }
  if (filters.sources && filters.sources.length > 0) {
    q = q.in('source_name', capList(filters.sources, FILTER_LIMITS.ARRAY_MAX_ITEMS));
  }
  if (filters.languages && filters.languages.length > 0) {
    q = q.in('language', capList(filters.languages, FILTER_LIMITS.ARRAY_MAX_ITEMS));
  }
  if (filters.postedWithin != null) {
    const since = new Date(Date.now() - filters.postedWithin * 24 * 3600 * 1000).toISOString();
    q = q.gte('posted_date', since);
  }
  return q;
}

function applySort(q: any, sort: JobSort) {
  const ascending = sort.direction === 'asc';
  // 'relevance' relies on the .textSearch already applied in applyFilters to
  // narrow to matching rows; we then order by recency so fresh + matching rows
  // float to the top. Without a textSearch this collapses to plain recency.
  switch (sort.by) {
    case 'salary':
      return q.order('salary_max', { ascending, nullsFirst: false });
    case 'company':
      return q.order('company', { ascending, nullsFirst: false });
    case 'relevance':
    case 'posted_date':
    default:
      return q.order('posted_date', { ascending, nullsFirst: false });
  }
}

export const jobRepo: JobRepo = {
  async list(args = {}) {
    const filters = args.filters ?? {};
    const sort = args.sort ?? { by: 'posted_date', direction: 'desc' };
    const page = Math.max(1, args.page ?? 1);
    // Clamp pageSize to the shared cap and a floor of 1 (large ranges = a heavy
    // PostgREST scan; also set Supabase "Max rows" so a direct anon request can't
    // exceed it server-side).
    const pageSize = Math.min(FILTER_LIMITS.PAGE_SIZE_MAX, Math.max(1, args.pageSize ?? 20));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const supabase = createClient();
    let q = supabase.from('jobs').select(SELECT_COLS, { count: 'exact' });
    q = applyFilters(q, filters);
    q = applySort(q, sort);
    q = q.range(from, to);

    const { data, error, count } = await q;
    if (error) throw new Error(error.message);

    const items = (data ?? []).map((row) => toJobView(row as unknown as JobRow));
    const total = count ?? items.length;
    return {
      items,
      total,
      page,
      pageSize,
      hasMore: from + items.length < total,
    } satisfies Pagination<JobView>;
  },

  async byId(id) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('jobs')
      .select(SELECT_COLS)
      .eq('fingerprint', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return toJobView(data as unknown as JobRow);
  },

  async recommend(userId, limit) {
    const supabase = createClient();

    // Pull the user's domain bucket + desired locations from profiles.
    const { data: profile } = await supabase
      .from('profiles')
      .select('preferred_locations, domains:domain_id(slug)')
      .eq('id', userId)
      .maybeSingle();

    const rawLocations = ((profile as { preferred_locations?: string[] } | null)?.preferred_locations ?? []).filter(
      (l) => l && l !== 'Télétravail' && l !== 'Autre',
    );
    // Cap even self-owned data — a user with a hostile profile row (or, more
    // realistically, a huge legitimate preferred_locations list) shouldn't be
    // able to build a giant OR clause on their recommendation call.
    const locations = capList(rawLocations, FILTER_LIMITS.ARRAY_MAX_ITEMS);
    const domainSlug =
      (profile as { domains?: { slug?: string } | null } | null)?.domains?.slug ?? null;

    let q = supabase.from('jobs').select(SELECT_COLS).eq('status', 'active');
    if (domainSlug) {
      // The category text varies per source; ILIKE on the slug root is a soft
      // narrowing rather than a hard equality (better recall, similar precision).
      const root = domainSlug.split('-')[0];
      q = q.ilike('category', `%${root}%`);
    }
    if (locations.length > 0) {
      const ors = locations
        .flatMap((loc) => {
          const esc = escapeOrToken(capLen(loc, FILTER_LIMITS.LOCATION_MAX_CHARS));
          if (!esc) return [];
          return [`city.ilike.%${esc}%`, `region.ilike.%${esc}%`];
        })
        .join(',');
      if (ors) q = q.or(`${ors},is_remote.not.is.null`);
    }
    q = q.order('posted_date', { ascending: false, nullsFirst: false }).limit(Math.min(FILTER_LIMITS.PAGE_SIZE_MAX, limit ?? 10));

    const { data, error } = await q;
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => toJobView(row as unknown as JobRow));
  },

  async save(userId, jobId) {
    const supabase = createClient();
    // RLS enforces auth.uid() = user_id on saved_jobs INSERT, so the userId
    // we receive here must equal the signed-in user. Composite PK on
    // (user_id, job_fingerprint) makes this idempotent — re-saving is a no-op.
    const { error } = await supabase
      .from('saved_jobs')
      .upsert({ user_id: userId, job_fingerprint: jobId }, { onConflict: 'user_id,job_fingerprint' });
    if (error) throw new Error(error.message);
  },

  async unsave(userId, jobId) {
    const supabase = createClient();
    const { error } = await supabase
      .from('saved_jobs')
      .delete()
      .eq('user_id', userId)
      .eq('job_fingerprint', jobId);
    if (error) throw new Error(error.message);
  },

  async savedFor(userId) {
    const supabase = createClient();
    // Two-step: read bookmarks ordered by created_at desc, then fetch the jobs.
    // Single embedded join is tempting but Supabase rejects active-row filtering
    // through the FK alias cleanly; this is simpler and keeps the active-only
    // semantics consistent with the rest of the repo.
    //
    // Callers that render the whole saved-jobs page should use `savedForPage`;
    // this variant is kept for /jobs which only needs the fingerprint set.
    const { data: rows, error } = await supabase
      .from('saved_jobs')
      .select('job_fingerprint, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r) => (r as { job_fingerprint: string }).job_fingerprint);
    if (ids.length === 0) return [];

    const { data: jobs, error: jobsError } = await supabase
      .from('jobs')
      .select(SELECT_COLS)
      .in('fingerprint', ids);
    if (jobsError) throw new Error(jobsError.message);

    // Preserve the saved_at ordering from the bookmark table.
    const byId = new Map(
      (jobs ?? []).map((j) => [(j as unknown as JobRow).fingerprint, toJobView(j as unknown as JobRow)] as const),
    );
    return ids.map((id) => byId.get(id)).filter((j): j is JobView => Boolean(j));
  },

  async savedForPage(userId, args = {}) {
    const page = Math.max(1, args.page ?? 1);
    const pageSize = Math.min(FILTER_LIMITS.PAGE_SIZE_MAX, Math.max(1, args.pageSize ?? 20));
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const supabase = createClient();
    // Page over the bookmark table (indexed on user_id, created_at desc — see
    // saved_jobs_user_idx in 0002). `count: 'exact'` returns the total so the
    // Pagination component can render page numbers.
    const { data: rows, error, count } = await supabase
      .from('saved_jobs')
      .select('job_fingerprint, created_at', { count: 'exact' })
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .range(from, to);
    if (error) throw new Error(error.message);
    const ids = (rows ?? []).map((r) => (r as { job_fingerprint: string }).job_fingerprint);
    const total = count ?? ids.length;

    if (ids.length === 0) {
      return { items: [], total, page, pageSize, hasMore: false } satisfies Pagination<JobView>;
    }

    const { data: jobs, error: jobsError } = await supabase
      .from('jobs')
      .select(SELECT_COLS)
      .in('fingerprint', ids);
    if (jobsError) throw new Error(jobsError.message);

    const byId = new Map(
      (jobs ?? []).map((j) => [(j as unknown as JobRow).fingerprint, toJobView(j as unknown as JobRow)] as const),
    );
    const items = ids.map((id) => byId.get(id)).filter((j): j is JobView => Boolean(j));

    return {
      items,
      total,
      page,
      pageSize,
      hasMore: from + items.length < total,
    } satisfies Pagination<JobView>;
  },

  async isSaved(userId, jobId) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('saved_jobs')
      .select('user_id')
      .eq('user_id', userId)
      .eq('job_fingerprint', jobId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return !!data;
  },
};

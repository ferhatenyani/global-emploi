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
  // `relevance` is best-effort: when used with .textSearch, Postgres orders by
  // ts_rank if we ask. The Supabase JS client doesn't expose ts_rank directly,
  // so we fall back to recency — good enough for the user-facing surface.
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
    const pageSize = Math.min(FILTER_LIMITS.PAGE_SIZE_MAX, args.pageSize ?? 20);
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

  // Bookmark + recommendation surfaces are end-user features that live on
  // apps/web. The admin app's UI never invokes them (grep is clean), so they
  // throw loudly here rather than delegating to seeded fixtures — a silent
  // mock in an admin build was the exact kind of "looks real, isn't" trap
  // this cleanup exists to eliminate. If a future admin surface ever needs
  // them, wire against public.saved_jobs / match_new_jobs directly and drop
  // these stubs.
  async recommend() {
    throw new Error('jobRepo.recommend: end-user feature, not available in the admin app.');
  },
  async save() {
    throw new Error('jobRepo.save: end-user feature, not available in the admin app.');
  },
  async unsave() {
    throw new Error('jobRepo.unsave: end-user feature, not available in the admin app.');
  },
  async savedFor() {
    throw new Error('jobRepo.savedFor: end-user feature, not available in the admin app.');
  },
  async savedForPage() {
    throw new Error('jobRepo.savedForPage: end-user feature, not available in the admin app.');
  },
  async isSaved() {
    throw new Error('jobRepo.isSaved: end-user feature, not available in the admin app.');
  },
};

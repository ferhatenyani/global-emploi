import type { JobFilters, JobSort, JobView, Pagination, StoredJob } from '@jobmarket/types';
import { JOBS } from '../data/jobs';
import { USERS, DEMO_USER_ID } from '../data/users';
import { delay } from '../lib/latency';

interface ListArgs {
  filters?: JobFilters;
  sort?: JobSort;
  page?: number;
  pageSize?: number;
}

// In-memory mutable copies (so save/unsave mutations persist for the session).
const jobIndex: Map<string, StoredJob> = new Map(JOBS.map((j) => [j.fingerprint, j]));
const userSaves: Map<string, Set<string>> = new Map();
for (const u of USERS) userSaves.set(u.id, new Set(u.savedJobIds));

function toView(job: StoredJob): JobView {
  return { ...job, id: job.fingerprint };
}

function matchesFilters(job: StoredJob, filters: JobFilters | undefined): boolean {
  if (!filters) return true;
  const f = filters;
  if (f.query) {
    const q = f.query.toLowerCase();
    const hay = `${job.title} ${job.company ?? ''} ${job.location.city ?? ''} ${job.location.region ?? ''} ${job.description ?? ''}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (f.locations && f.locations.length > 0) {
    const cityRegion = `${job.location.city ?? ''} ${job.location.region ?? ''}`.toLowerCase();
    const hit = f.locations.some((loc) => cityRegion.includes(loc.toLowerCase()));
    if (!hit) return false;
  }
  if (f.countries && f.countries.length > 0) {
    if (!job.location.country || !f.countries.includes(job.location.country)) return false;
  }
  if (f.contractTypes && f.contractTypes.length > 0) {
    if (!job.contract_type || !f.contractTypes.includes(job.contract_type)) return false;
  }
  if (f.isRemote && f.isRemote.length > 0) {
    if (!job.is_remote || !f.isRemote.includes(job.is_remote)) return false;
  }
  if (f.salaryMin != null) {
    const v = job.salary_min ?? job.salary_max;
    if (v == null || v < f.salaryMin) return false;
  }
  if (f.salaryMax != null) {
    const v = job.salary_max ?? job.salary_min;
    if (v == null || v > f.salaryMax) return false;
  }
  if (f.sources && f.sources.length > 0) {
    if (!f.sources.includes(job.source_name)) return false;
  }
  if (f.languages && f.languages.length > 0) {
    if (!job.language || !f.languages.includes(job.language as 'fr' | 'en')) return false;
  }
  if (f.postedWithin) {
    if (!job.posted_date) return false;
    const days = (Date.now() - Date.parse(job.posted_date)) / (24 * 3600 * 1000);
    if (days > f.postedWithin) return false;
  }
  return true;
}

function compare(a: StoredJob, b: StoredJob, sort: JobSort): number {
  const dir = sort.direction === 'asc' ? 1 : -1;
  switch (sort.by) {
    case 'posted_date': {
      const ad = a.posted_date ? Date.parse(a.posted_date) : 0;
      const bd = b.posted_date ? Date.parse(b.posted_date) : 0;
      return (ad - bd) * dir;
    }
    case 'salary': {
      const av = a.salary_max ?? a.salary_min ?? 0;
      const bv = b.salary_max ?? b.salary_min ?? 0;
      return (av - bv) * dir;
    }
    case 'company':
      return (a.company ?? '').localeCompare(b.company ?? '') * dir;
    default:
      return ((a.last_seen_at ? Date.parse(a.last_seen_at) : 0) - (b.last_seen_at ? Date.parse(b.last_seen_at) : 0)) * dir;
  }
}

function paginate<T>(items: T[], page: number, pageSize: number): Pagination<T> {
  const safePage = Math.max(1, page);
  const start = (safePage - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    total: items.length,
    page: safePage,
    pageSize,
    hasMore: start + pageSize < items.length,
  };
}

export interface SavedForPageArgs {
  page?: number;
  pageSize?: number;
}

export interface JobRepo {
  list(args?: ListArgs): Promise<Pagination<JobView>>;
  byId(id: string): Promise<JobView | null>;
  recommend(userId: string, limit?: number): Promise<JobView[]>;
  save(userId: string, jobId: string): Promise<void>;
  unsave(userId: string, jobId: string): Promise<void>;
  /**
   * All saved jobs for the user — used by /jobs to build the "saved ids" set
   * for card decoration. Callers that render a saved-jobs page should use
   * `savedForPage` instead to avoid loading the entire bookmark set at once.
   */
  savedFor(userId: string): Promise<JobView[]>;
  /** Paginated variant of savedFor for the /saved page. */
  savedForPage(userId: string, args?: SavedForPageArgs): Promise<Pagination<JobView>>;
  isSaved(userId: string, jobId: string): Promise<boolean>;
}

export const jobRepo: JobRepo = {
  async list(args = {}) {
    const filters = args.filters ?? {};
    const sort = args.sort ?? { by: 'posted_date', direction: 'desc' };
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;

    let pool = Array.from(jobIndex.values());

    if (filters.savedOnly) {
      const saved = userSaves.get(DEMO_USER_ID) ?? new Set<string>();
      pool = pool.filter((j) => saved.has(j.fingerprint));
    }

    pool = pool.filter((j) => matchesFilters(j, filters));
    pool.sort((a, b) => compare(a, b, sort));

    return delay(paginate(pool.map(toView), page, pageSize));
  },

  async byId(id) {
    const job = jobIndex.get(id);
    return delay(job ? toView(job) : null);
  },

  async recommend(userId, limit = 12) {
    const user = USERS.find((u) => u.id === userId) ?? USERS[0];
    if (!user) return delay([]);
    const domainKeyword = user.profile.domain.replace('_', ' ');
    const matches = Array.from(jobIndex.values())
      .filter((j) => j.status === 'active')
      .map((j) => {
        let score = 0;
        if (j.category?.toLowerCase().includes(domainKeyword)) score += 4;
        if (user.profile.skills.some((s) => j.description?.toLowerCase().includes(s.toLowerCase()))) score += 3;
        if (user.profile.desiredRemote.includes(j.is_remote ?? 'on_site')) score += 1;
        if (user.profile.desiredLocations.some((loc) => j.location.city?.includes(loc))) score += 2;
        if (j.posted_date) {
          const days = (Date.now() - Date.parse(j.posted_date)) / (24 * 3600 * 1000);
          if (days < 7) score += 1;
        }
        return { job: j, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map((x) => toView(x.job));
    return delay(matches);
  },

  async save(userId, jobId) {
    const set = userSaves.get(userId) ?? new Set<string>();
    set.add(jobId);
    userSaves.set(userId, set);
    await delay(undefined);
  },

  async unsave(userId, jobId) {
    const set = userSaves.get(userId);
    set?.delete(jobId);
    await delay(undefined);
  },

  async savedFor(userId) {
    const set = userSaves.get(userId) ?? new Set<string>();
    const items: JobView[] = [];
    set.forEach((id) => {
      const job = jobIndex.get(id);
      if (job) items.push(toView(job));
    });
    items.sort((a, b) => (b.posted_date ?? '').localeCompare(a.posted_date ?? ''));
    return delay(items);
  },

  async savedForPage(userId, args = {}) {
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;
    const all = await this.savedFor(userId);
    return paginate(all, page, pageSize);
  },

  async isSaved(userId, jobId) {
    return delay(!!userSaves.get(userId)?.has(jobId));
  },
};

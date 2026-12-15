/**
 * URL <-> Filters serialization for the /jobs page so every filter combination
 * is shareable. Kept in a pure module so both server and client can call it.
 */
import type { ContractType, JobSort, Language, RemoteType, SourceName } from '@jobmarket/types';
import {
  CONTRACT_OPTIONS,
  SOURCE_OPTIONS,
} from './format';
import { resolveCountry } from './profile-constants';
import {
  DEFAULT_FILTERS,
  type FiltersState,
  type PostedWithinValue,
  type RemoteFilterValue,
  SALARY_MAX,
  SALARY_MIN,
} from '../_components/filter-panel';

const CONTRACT_VALUES = new Set<ContractType>(CONTRACT_OPTIONS.map((c) => c.value));
const SOURCE_VALUES = new Set<SourceName>(SOURCE_OPTIONS.map((s) => s.value));
const LANG_VALUES = new Set<Language>(['fr', 'en']);
const REMOTE_VALUES = new Set<RemoteType>(['remote', 'hybrid', 'on_site']);

type ParamsLike = URLSearchParams | { get(key: string): string | null };

function getCsv(p: ParamsLike, key: string): string[] {
  const raw = p.get(key);
  if (!raw) return [];
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

export function filtersFromParams(p: ParamsLike): FiltersState {
  const out: FiltersState = { ...DEFAULT_FILTERS };

  const q = p.get('q');
  if (q) out.query = q;

  const country = resolveCountry(p.get('country'));
  if (country) out.country = country;

  const locations = getCsv(p, 'location');
  if (locations.length) out.locations = locations;

  const contracts = getCsv(p, 'contract').filter((v): v is ContractType =>
    CONTRACT_VALUES.has(v as ContractType),
  );
  if (contracts.length) out.contractTypes = contracts;

  const remote = p.get('remote');
  if (remote === 'all' || REMOTE_VALUES.has(remote as RemoteType)) {
    out.remote = remote as RemoteFilterValue;
  }

  const minS = p.get('minSalary');
  const maxS = p.get('maxSalary');
  const min = minS ? Number(minS) : SALARY_MIN;
  const max = maxS ? Number(maxS) : SALARY_MAX;
  out.salary = [
    Number.isFinite(min) ? Math.max(SALARY_MIN, Math.min(SALARY_MAX, min)) : SALARY_MIN,
    Number.isFinite(max) ? Math.max(SALARY_MIN, Math.min(SALARY_MAX, max)) : SALARY_MAX,
  ];

  const sources = getCsv(p, 'source').filter((v): v is SourceName =>
    SOURCE_VALUES.has(v as SourceName),
  );
  if (sources.length) out.sources = sources;

  const langs = getCsv(p, 'lang').filter((v): v is Language => LANG_VALUES.has(v as Language));
  if (langs.length) out.languages = langs;

  const within = p.get('postedWithin');
  if (within === '1' || within === '7' || within === '30') {
    out.postedWithin = Number(within) as PostedWithinValue;
  }

  return out;
}

export interface ExtraQueryState {
  sort: JobSort;
  view: 'list' | 'grid';
  page: number;
}

export function sortFromParams(p: ParamsLike): JobSort {
  const raw = p.get('sort');
  if (raw === 'salary_desc') return { by: 'salary', direction: 'desc' };
  if (raw === 'salary_asc') return { by: 'salary', direction: 'asc' };
  if (raw === 'relevance') return { by: 'relevance', direction: 'desc' };
  return { by: 'posted_date', direction: 'desc' };
}

export function sortToParam(sort: JobSort): string {
  if (sort.by === 'salary') return sort.direction === 'asc' ? 'salary_asc' : 'salary_desc';
  if (sort.by === 'relevance') return 'relevance';
  return 'recent';
}

export function viewFromParams(p: ParamsLike): 'list' | 'grid' {
  const v = p.get('view');
  return v === 'grid' ? 'grid' : 'list';
}

export function pageFromParams(p: ParamsLike): number {
  const v = p.get('page');
  const n = v ? Number(v) : 1;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
}

/** Build a URLSearchParams reflecting the current state. Omit defaults to keep
 *  URLs clean. */
export function buildParams(
  filters: FiltersState,
  extra: ExtraQueryState,
): URLSearchParams {
  const sp = new URLSearchParams();
  if (filters.query.trim()) sp.set('q', filters.query.trim());
  if (filters.country) sp.set('country', filters.country);
  if (filters.locations.length) sp.set('location', filters.locations.join(','));
  if (filters.contractTypes.length) sp.set('contract', filters.contractTypes.join(','));
  if (filters.remote !== 'all') sp.set('remote', filters.remote);
  if (filters.salary[0] > SALARY_MIN) sp.set('minSalary', String(filters.salary[0]));
  if (filters.salary[1] < SALARY_MAX) sp.set('maxSalary', String(filters.salary[1]));
  if (filters.sources.length) sp.set('source', filters.sources.join(','));
  if (filters.languages.length) sp.set('lang', filters.languages.join(','));
  if (filters.postedWithin !== 'all') sp.set('postedWithin', String(filters.postedWithin));
  if (extra.sort.by !== 'posted_date' || extra.sort.direction !== 'desc') {
    sp.set('sort', sortToParam(extra.sort));
  }
  if (extra.view !== 'list') sp.set('view', extra.view);
  if (extra.page > 1) sp.set('page', String(extra.page));
  return sp;
}

/** Convert filter state into the JobFilters shape expected by jobRepo. */
export function filtersToRepoFilters(f: FiltersState) {
  const isRemoteArr = f.remote === 'all' ? undefined : [f.remote];
  return {
    query: f.query.trim() || undefined,
    // Both mock and Supabase jobRepos accept `countries` (see
    // packages/mock/src/repos/jobRepo.ts and apps/web/lib/repos/jobRepo.real.ts).
    // The top-of-page selector is a single-choice UI, so wrap in a one-element
    // array — the repo does an IN() over the list under the hood.
    countries: f.country ? [f.country] : undefined,
    locations: f.locations.length ? f.locations : undefined,
    contractTypes: f.contractTypes.length ? f.contractTypes : undefined,
    isRemote: isRemoteArr,
    salaryMin: f.salary[0] > SALARY_MIN ? f.salary[0] : undefined,
    salaryMax: f.salary[1] < SALARY_MAX ? f.salary[1] : undefined,
    sources: f.sources.length ? f.sources : undefined,
    languages: f.languages.length ? f.languages : undefined,
    postedWithin: f.postedWithin === 'all' ? undefined : f.postedWithin,
  };
}

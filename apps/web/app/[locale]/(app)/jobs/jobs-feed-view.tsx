'use client';
/**
 * /jobs — main authenticated feed.
 *
 *  - Sticky desktop filter sidebar (≥lg) / bottom drawer (<lg)
 *  - Recommended rail above the main list
 *  - URL-synced filters so any combination is shareable
 *  - List / Grid view toggle (defaults: list on mobile, grid on desktop)
 *  - Sort dropdown, active-filter chips, pagination
 *  - Skeletons during loading; empty + error states with recovery actions
 */
import {
  AlertCircle,
  Globe2,
  LayoutGrid,
  List as ListIcon,
  RotateCcw,
  Search as SearchIcon,
  SlidersHorizontal,
} from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  Drawer,
  EmptyState,
  IconButton,
  Pagination,
  Select,
  cn,
  useToast,
} from '@jobmarket/ui';
import { useRouter } from '@/i18n/navigation';
import { jobRepo } from '@/lib/repos';
import { useCurrentUser } from '@/lib/hooks/useCurrentUser';
import type { JobSort, JobView } from '@jobmarket/types';
import { JobCard, JobCardSkeleton } from '../_components/job-card';
import { ActiveFilterChips } from '../_components/active-filter-chips';
import { RecommendedRail } from '../_components/recommended-rail';
import {
  DEFAULT_FILTERS,
  FilterPanel,
  countActiveFilters,
  type FiltersState,
} from '../_components/filter-panel';
import {
  buildParams,
  filtersFromParams,
  filtersToRepoFilters,
  pageFromParams,
  sortFromParams,
  viewFromParams,
} from '../_lib/filters-url';
import { COUNTRY_OPTIONS, resolveCountry } from '../_lib/profile-constants';

const PAGE_SIZE = 20;

type SortOptionKey = 'recent' | 'salary_desc' | 'relevance';

const SORT_OPTIONS: { value: SortOptionKey; sort: JobSort }[] = [
  { value: 'recent', sort: { by: 'posted_date', direction: 'desc' } },
  { value: 'salary_desc', sort: { by: 'salary', direction: 'desc' } },
  { value: 'relevance', sort: { by: 'relevance', direction: 'desc' } },
];

function sortValueOf(sort: JobSort): SortOptionKey {
  if (sort.by === 'salary') return 'salary_desc';
  if (sort.by === 'relevance') return 'relevance';
  return 'recent';
}

function JobsFeedPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();
  const t = useTranslations('jobs.list');
  const tActions = useTranslations('common.actions');

  // Hydrate state from the URL on first render and whenever it changes
  // externally (back/forward navigation, shared link).
  const initialFilters = useMemo(() => filtersFromParams(searchParams), [searchParams]);
  const initialSort = useMemo(() => sortFromParams(searchParams), [searchParams]);
  const initialView = useMemo(() => viewFromParams(searchParams), [searchParams]);
  const initialPage = useMemo(() => pageFromParams(searchParams), [searchParams]);

  const [filters, setFilters] = useState<FiltersState>(initialFilters);
  const [sort, setSort] = useState<JobSort>(initialSort);
  const [view, setView] = useState<'list' | 'grid'>(initialView);
  const [page, setPage] = useState(initialPage);

  const [items, setItems] = useState<JobView[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [recommended, setRecommended] = useState<JobView[]>([]);
  const [recommendedLoading, setRecommendedLoading] = useState(true);

  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  // Resolve the signed-in user id once. Save/unsave/savedFor require auth.uid()
  // to match user_id under saved_jobs RLS; the (app) layout guarantees a
  // session exists by the time children render, so this resolves quickly.
  const [userId, setUserId] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  // Draft state while drawer is open so it only commits on "Appliquer".
  const [drawerDraft, setDrawerDraft] = useState<FiltersState>(filters);

  // Track unmount/cancellation across loaders.
  const reqIdRef = useRef(0);

  const sortOptions = useMemo(
    () => [
      { value: 'recent', label: t('sortRecent') },
      { value: 'salary_desc', label: t('sortSalaryDesc') },
      { value: 'relevance', label: t('sortRelevance') },
    ],
    [t],
  );

  // Keep URL in sync with state. We use `replace` (not `push`) so that filter
  // changes don't pollute browser history with intermediate states — only the
  // initial /jobs entry stays in the stack.
  useEffect(() => {
    const params = buildParams(filters, { sort, view, page });
    const next = params.toString();
    const current = searchParams.toString();
    if (next !== current) {
      router.replace(`/jobs${next ? `?${next}` : ''}`, { scroll: false });
    }
    // We deliberately exclude searchParams/router so this only runs when
    // *state* changes. The reverse direction (URL → state, for back/forward)
    // is intentionally not implemented — `replace` semantics mean back exits
    // the page rather than rewinding individual filter changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, sort, view, page]);

  // User is shared across the (app) shell via SWR — we only consume the cached
  // value here and trigger a saved_jobs fetch when it lands. Massive reduction
  // in DB round-trips: navigating /jobs → /profile → /jobs no longer re-fetches
  // currentUser. See lib/hooks/useCurrentUser.ts.
  const { data: currentUser } = useCurrentUser();
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    void (async () => {
      setUserId(currentUser.id);
      try {
        const saved = await jobRepo.savedFor(currentUser.id);
        if (!active) return;
        setSavedIds(new Set(saved.map((j) => j.id)));
      } catch {
        // non-blocking — if we can't resolve saved set, the save buttons no-op.
      }
    })();
    return () => {
      active = false;
    };
  }, [currentUser]);

  // Load main list whenever query state changes.
  const loadList = useCallback(async () => {
    const id = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    try {
      const repoFilters = filtersToRepoFilters(filters);
      const result = await jobRepo.list({
        filters: repoFilters,
        sort,
        page,
        pageSize: PAGE_SIZE,
      });
      if (id !== reqIdRef.current) return;
      setItems(result.items);
      setTotal(result.total);
    } catch (e) {
      if (id !== reqIdRef.current) return;
      setError(t('error.description'));
    } finally {
      if (id === reqIdRef.current) setLoading(false);
    }
  }, [filters, sort, page, t]);

  useEffect(() => {
    void (async () => {
      await loadList();
    })();
  }, [loadList]);

  // Recommended rail loads once the user id resolves. `recommend` still runs
  // against the mock fixtures (the matching logic lives in the notifier and
  // hasn't been ported to a browser-callable RPC yet).
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void (async () => {
      setRecommendedLoading(true);
      try {
        const jobs = await jobRepo.recommend(userId, 8);
        if (!active) return;
        setRecommended(jobs);
      } catch {
        if (!active) return;
        setRecommended([]);
      } finally {
        if (active) setRecommendedLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [userId]);

  const handleToggleSave = useCallback(
    async (job: JobView, willSave: boolean) => {
      if (!userId) return;
      // Optimistic update
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (willSave) next.add(job.id);
        else next.delete(job.id);
        return next;
      });
      try {
        if (willSave) {
          await jobRepo.save(userId, job.id);
          toast.show({
            title: t('toast.saved'),
            description: job.title,
            variant: 'success',
            durationMs: 2200,
          });
        } else {
          await jobRepo.unsave(userId, job.id);
          toast.show({
            title: t('toast.unsaved'),
            description: job.title,
            variant: 'default',
            durationMs: 2200,
          });
        }
      } catch (e) {
        // revert
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (willSave) next.delete(job.id);
          else next.add(job.id);
          return next;
        });
        toast.show({
          title: t('toast.error'),
          description: t('toast.errorDescription'),
          variant: 'error',
        });
      }
    },
    [toast, userId, t],
  );

  // When filters change, reset to page 1 — only if user changed filters, not page.
  const applyFilters = useCallback((next: FiltersState) => {
    setFilters(next);
    setPage(1);
  }, []);

  const openDrawer = () => {
    setDrawerDraft(filters);
    setDrawerOpen(true);
  };

  const applyDrawer = () => {
    applyFilters(drawerDraft);
    setDrawerOpen(false);
  };

  const activeCount = countActiveFilters(filters);
  const showRail = !loading && total > 0 && page === 1 && activeCount === 0 && filters.query === '';

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Page header. Title + country selector share the top row on tablet
          and up; mobile stacks them so the H1 doesn't get crowded by the
          select (which is intentionally full-width there for a bigger tap
          target). The URL-synced country choice persists across filters. */}
      <header className="mb-6 sm:mb-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">
            {t('title')}
          </h1>
          <JobsCountrySelector
            value={filters.country}
            onChange={(next) => applyFilters({ ...filters, country: next })}
            className="w-full sm:w-auto"
          />
        </div>
        <p className="mt-2 text-sm text-text-secondary sm:mt-1.5 sm:text-base">
          {loading && total === 0 ? (
            <span className="inline-block h-4 w-64 rounded bg-surface-muted" aria-hidden="true" />
          ) : (
            t('resultsCount', { count: total })
          )}
        </p>
      </header>

      {/* Recommended rail — only on page 1 with no active filters */}
      {showRail || recommendedLoading ? (
        <RecommendedRail
          jobs={recommended}
          loading={recommendedLoading}
          savedIds={savedIds}
          onToggleSave={handleToggleSave}
          className="mb-8 sm:mb-10"
        />
      ) : null}

      {/* Main grid: sidebar + list */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8 xl:gap-10">
        {/* Desktop sidebar. Sticky + fixed height + overflow live directly on
            the aside (not a wrapping div) with `self-start` so the grid row
            doesn't stretch the aside. This is the pattern that reliably lets
            wheel/trackpad input scroll inside the sidebar rather than
            chaining to the page. */}
        <aside className="hidden lg:sticky lg:top-[80px] lg:block lg:h-[calc(100vh-100px)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:rounded-2xl lg:border lg:border-border/60 lg:bg-surface-muted lg:p-5 lg:shadow-xs">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="text-sm font-semibold tracking-tight text-text">{t('filters')}</h2>
            {activeCount > 0 ? (
              <button
                type="button"
                onClick={() => applyFilters({ ...DEFAULT_FILTERS })}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
              >
                <RotateCcw className="h-3 w-3" />
                {t('reset')}
              </button>
            ) : null}
          </div>
          <FilterPanel value={filters} onChange={applyFilters} />
        </aside>

        {/* Main column */}
        <div className="min-w-0">
          {/* Action bar */}
          <div className="mb-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              {/* Mobile filter button */}
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<SlidersHorizontal className="h-4 w-4" />}
                onClick={openDrawer}
                className="lg:hidden"
              >
                {t('filters')}
                {activeCount > 0 ? (
                  <Badge variant="primary" size="sm" className="ms-1">
                    {activeCount}
                  </Badge>
                ) : null}
              </Button>
              {/* Spacer on desktop where filter button is hidden */}
              <span className="hidden lg:block" />

              <div className="flex items-center gap-2">
                {/* View toggle (desktop) */}
                <div
                  role="group"
                  aria-label={t('viewGroupLabel')}
                  className="hidden items-center gap-0.5 rounded-lg bg-surface-muted p-0.5 sm:flex"
                >
                  <IconButton
                    aria-label={t('viewList')}
                    aria-pressed={view === 'list'}
                    variant="ghost"
                    size="sm"
                    onClick={() => setView('list')}
                    className={cn(
                      'h-8 w-8 min-h-0 min-w-0 [&_svg]:h-4 [&_svg]:w-4',
                      view === 'list'
                        ? 'bg-surface text-text shadow-xs'
                        : 'text-text-tertiary hover:text-text',
                    )}
                  >
                    <ListIcon />
                  </IconButton>
                  <IconButton
                    aria-label={t('viewGrid')}
                    aria-pressed={view === 'grid'}
                    variant="ghost"
                    size="sm"
                    onClick={() => setView('grid')}
                    className={cn(
                      'h-8 w-8 min-h-0 min-w-0 [&_svg]:h-4 [&_svg]:w-4',
                      view === 'grid'
                        ? 'bg-surface text-text shadow-xs'
                        : 'text-text-tertiary hover:text-text',
                    )}
                  >
                    <LayoutGrid />
                  </IconButton>
                </div>
                {/* Sort */}
                <Select
                  size="sm"
                  aria-label={t('sortLabel')}
                  value={sortValueOf(sort)}
                  onChange={(e) => {
                    const opt = SORT_OPTIONS.find((o) => o.value === e.target.value);
                    if (opt) {
                      setSort(opt.sort);
                      setPage(1);
                    }
                  }}
                  options={sortOptions}
                  className="!w-auto min-w-[160px]"
                />
              </div>
            </div>
            <ActiveFilterChips filters={filters} onChange={applyFilters} />
          </div>

          {/* Results */}
          {error ? (
            <Card variant="outline" padding="lg">
              <CardBody className="flex flex-col items-center gap-3 text-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-error-500/10 text-error-600">
                  <AlertCircle aria-hidden="true" className="h-6 w-6" />
                </span>
                <div>
                  <h3 className="text-base font-semibold text-text">{t('error.title')}</h3>
                  <p className="mt-1 text-sm text-text-secondary">{error}</p>
                </div>
                <Button size="sm" variant="secondary" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={loadList}>
                  {t('error.retry')}
                </Button>
              </CardBody>
            </Card>
          ) : loading ? (
            <div
              className={cn(
                view === 'grid'
                  ? 'grid grid-cols-1 gap-4 sm:grid-cols-2'
                  : 'flex flex-col gap-3',
              )}
            >
              {Array.from({ length: 6 }).map((_, i) => (
                <JobCardSkeleton key={i} variant={view === 'grid' ? 'grid' : 'list'} />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<SearchIcon />}
              title={t('empty.title')}
              description={t('empty.description')}
              action={
                <Button
                  variant="secondary"
                  size="md"
                  leftIcon={<RotateCcw className="h-4 w-4" />}
                  onClick={() => applyFilters({ ...DEFAULT_FILTERS })}
                >
                  {t('resetFilters')}
                </Button>
              }
            />
          ) : (
            <>
              <div
                className={cn(
                  view === 'grid'
                    ? 'grid grid-cols-1 gap-4 sm:grid-cols-2'
                    : 'flex flex-col gap-3',
                )}
              >
                {items.map((job) => (
                  <JobCard
                    key={job.id}
                    job={job}
                    saved={savedIds.has(job.id)}
                    onToggleSave={handleToggleSave}
                    variant={view === 'grid' ? 'grid' : 'list'}
                  />
                ))}
              </div>

              {total > PAGE_SIZE ? (
                <div className="mt-8 border-t border-border/60 pt-6">
                  <Pagination
                    page={page}
                    pageSize={PAGE_SIZE}
                    total={total}
                    onPageChange={(p) => {
                      setPage(p);
                      // Smooth-scroll to results top
                      const el = document.getElementById('main-content');
                      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  />
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        side="bottom"
        closeLabel={tActions('close')}
        title={t('filters')}
        description={t('activeFilters', { count: countActiveFilters(drawerDraft) })}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDrawerDraft({ ...DEFAULT_FILTERS })}
            >
              {t('reset')}
            </Button>
            <Button variant="primary" onClick={applyDrawer}>
              {t('apply')}
            </Button>
          </>
        }
      >
        <div className="py-2">
          <FilterPanel value={drawerDraft} onChange={setDrawerDraft} />
        </div>
      </Drawer>
    </div>
  );
}

interface JobsCountrySelectorProps {
  value: string | null;
  onChange: (next: string | null) => void;
  className?: string;
}

function JobsCountrySelector({ value, onChange, className }: JobsCountrySelectorProps) {
  const t = useTranslations('jobs.list');
  const tCountries = useTranslations('account.profileFields.countries');
  const options = useMemo(
    () => [
      { value: '', label: t('countryAll') },
      ...COUNTRY_OPTIONS.map((code) => ({ value: code, label: tCountries(code) })),
    ],
    [t, tCountries],
  );
  // Icon-prefixed select: globe glyph replaces the redundant "PAYS" label
  // (the H1 to the left, and the "All countries" default option, both make
  // context obvious). Full-width on mobile so the tap target hits the whole
  // row edge-to-edge; compact on tablet+ where it sits inline with the H1.
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Globe2
        aria-hidden="true"
        className="hidden h-4 w-4 shrink-0 text-text-tertiary sm:inline-block"
      />
      <Select
        id="jobs-country-select"
        size="sm"
        aria-label={t('countryAriaLabel')}
        value={value ?? ''}
        onChange={(e) => {
          const next = resolveCountry(e.target.value);
          onChange(next);
        }}
        options={options}
        className="!w-full sm:!w-auto sm:min-w-[180px]"
      />
    </div>
  );
}

function JobsPageFallback() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <div className="mb-6 space-y-2">
        <div className="h-7 w-48 rounded bg-surface-muted" aria-hidden="true" />
        <div className="h-4 w-72 rounded bg-surface-muted" aria-hidden="true" />
      </div>
      <div className="h-44 rounded-2xl bg-surface-muted/40" aria-hidden="true" />
    </div>
  );
}

// useSearchParams() requires a Suspense boundary in the Next.js App Router so
// the page can statically pre-render the chrome around it.
export function JobsFeedView() {
  return (
    <Suspense fallback={<JobsPageFallback />}>
      <JobsFeedPageInner />
    </Suspense>
  );
}

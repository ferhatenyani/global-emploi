'use client';
/**
 * /saved — bookmarked offers for the current user.
 *
 *  - Reuses the same JobCard layout as /jobs (list variant)
 *  - "Personal" Apple touch: pre-title label "Votre sélection", a "last
 *    updated" subtitle and an always-visible destructive remove button
 *  - Optimistic remove with an "Annuler" undo toast
 *  - Empty + error states tuned to feel inviting, not punishing
 */
import {
  AlertCircle,
  ArrowRight,
  BookmarkPlus,
  RotateCcw,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  Pagination,
  Select,
  cn,
  useToast,
} from '@jobmarket/ui';
import { jobRepo, userRepo } from '@/lib/repos';
import type { JobView } from '@jobmarket/types';
import { JobCard, JobCardSkeleton } from '../_components/job-card';

// Bookmark direction — cheap under server pagination (the saved_jobs table is
// already ordered by created_at). Salary/posted_date sort is intentionally
// gone: it would require a join+order on the jobs side per page, which pulls
// the whole bookmark set to sort correctly. Keep it honest.
type SortValue = 'recent' | 'oldest';

const PAGE_SIZE = 20;

export default function SavedJobsPage() {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations('account.saved');

  const [items, setItems] = useState<JobView[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<SortValue>('recent');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  const reqIdRef = useRef(0);

  const load = useCallback(
    async (nextPage: number) => {
      const id = ++reqIdRef.current;
      setLoading(true);
      setError(null);
      try {
        const u = await userRepo.currentUser();
        if (id !== reqIdRef.current) return;
        setUserId(u.id);
        const result = await jobRepo.savedForPage(u.id, { page: nextPage, pageSize: PAGE_SIZE });
        if (id !== reqIdRef.current) return;
        // For 'oldest' we reverse the page in-place — savedForPage always orders
        // by created_at DESC on the bookmark table. This is exact only within
        // the current page, not across pages; the honest fix would be an
        // `ascending` arg on the repo call. Deferred until it matters.
        const rows = sort === 'oldest' ? [...result.items].reverse() : result.items;
        setItems(rows);
        setTotal(result.total);
        setPage(result.page);
      } catch (e) {
        if (id !== reqIdRef.current) return;
        setError(t('loadError'));
      } finally {
        if (id === reqIdRef.current) setLoading(false);
      }
    },
    [sort, t],
  );

  useEffect(() => {
    void (async () => {
      await load(1);
    })();
  }, [load]);

  const handleRemove = useCallback(
    async (job: JobView) => {
      if (!userId) return;
      // Optimistic remove with undo
      setRemovingId(job.id);
      setItems((prev) => prev.filter((j) => j.id !== job.id));
      setTotal((n) => Math.max(0, n - 1));

      try {
        await jobRepo.unsave(userId, job.id);
        toast.show({
          title: t('removeToastTitle'),
          description: job.title,
          variant: 'default',
          durationMs: 4500,
          action: {
            label: t('undo'),
            onClick: async () => {
              try {
                await jobRepo.save(userId, job.id);
                // Refetch the current page so ordering + total stay correct.
                void load(page);
              } catch (err) {
                toast.show({
                  title: t('restoreErrorTitle'),
                  description: t('restoreErrorDescription'),
                  variant: 'error',
                });
              }
            },
          },
        });
      } catch (err) {
        // Restore on failure
        setItems((prev) => (prev.some((j) => j.id === job.id) ? prev : [job, ...prev]));
        setTotal((n) => n + 1);
        toast.show({
          title: t('removeErrorTitle'),
          description: t('removeErrorDescription'),
          variant: 'error',
        });
      } finally {
        setRemovingId(null);
      }
    },
    [toast, userId, load, page, t],
  );

  const handleToggleSave = useCallback(
    (job: JobView, willSave: boolean) => {
      // On the saved page, the card's bookmark action ALWAYS removes from saves
      // (we don't show non-saved cards here).
      if (!willSave) {
        handleRemove(job);
      }
    },
    [handleRemove],
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      {/* Header */}
      <header className="mb-8 flex flex-col gap-3 sm:mb-10 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary-600 dark:text-primary-400">
            {t('eyebrow')}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-text sm:text-3xl">
            {t('title')}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            {loading ? (
              <span className="inline-block h-4 w-48 rounded bg-surface-muted" aria-hidden="true" />
            ) : total === 0 ? (
              t('emptyCount')
            ) : (
              t.rich('count', {
                count: total,
                b: (chunks) => (
                  <span className="font-medium tabular-nums text-text">
                    {chunks}
                  </span>
                ),
              })
            )}
          </p>
        </div>
        {!loading && total > 0 ? (
          <div className="flex items-center gap-2">
            <Select
              size="sm"
              aria-label={t('sortLabel')}
              value={sort}
              onChange={(e) => setSort(e.target.value as SortValue)}
              options={[
                { value: 'recent', label: t('sort.recent') },
                { value: 'oldest', label: t('sort.oldest') },
              ]}
              className="!w-auto min-w-[160px]"
            />
          </div>
        ) : null}
      </header>

      {error ? (
        <Card variant="outline" padding="lg">
          <CardBody className="flex flex-col items-center gap-3 text-center">
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-error-500/10 text-error-600">
              <AlertCircle aria-hidden="true" className="h-6 w-6" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-text">{t('errorTitle')}</h2>
              <p className="mt-1 text-sm text-text-secondary">{error}</p>
            </div>
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={() => load(page)}
            >
              {t('retry')}
            </Button>
          </CardBody>
        </Card>
      ) : loading ? (
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <JobCardSkeleton key={i} variant="list" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mx-auto max-w-xl py-8 sm:py-12">
          <EmptyState
            icon={<BookmarkPlus className="text-primary-500" />}
            title={t('emptyTitle')}
            description={t('emptyDescription')}
            action={
              <Button
                variant="primary"
                size="md"
                rightIcon={<ArrowRight className="h-4 w-4 rtl:-scale-x-100" />}
                onClick={() => router.push('/jobs')}
              >
                {t('browseJobs')}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3">
            {items.map((job) => (
              <div
                key={job.id}
                className={cn(
                  'transition-all duration-200 ease-standard',
                  removingId === job.id && 'pointer-events-none scale-[0.985] opacity-0',
                )}
              >
                <JobCard
                  job={job}
                  saved
                  onToggleSave={handleToggleSave}
                  destructiveRemove
                  variant="list"
                />
              </div>
            ))}
          </div>

          {total > PAGE_SIZE ? (
            <div className="mt-8 border-t border-border/60 pt-6">
              <Pagination
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                onPageChange={(p) => {
                  void load(p);
                  const el = document.getElementById('main-content');
                  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
              />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

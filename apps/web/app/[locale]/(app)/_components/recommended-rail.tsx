'use client';
/**
 * Horizontally-scrolling "Recommandées pour vous" rail. Renders skeletons
 * while data loads and gracefully disappears when there are no matches.
 */
import { Sparkles } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@jobmarket/ui';
import type { JobView } from '@jobmarket/types';
import { JobCard, JobCardSkeleton } from './job-card';

export interface RecommendedRailProps {
  jobs: JobView[];
  loading: boolean;
  savedIds: Set<string>;
  onToggleSave: (job: JobView, willSave: boolean) => void;
  className?: string;
}

export function RecommendedRail({
  jobs,
  loading,
  savedIds,
  onToggleSave,
  className,
}: RecommendedRailProps) {
  const t = useTranslations('jobs.recommended');
  if (!loading && jobs.length === 0) return null;

  return (
    <section
      aria-labelledby="recommended-heading"
      className={cn(
        // Panel gets a very soft primary-tinted wash, distinct from the
        // plain job list below. Opacity is deliberately low (~5% light /
        // ~8% dark) so job cards inside still pop against it.
        'relative overflow-hidden rounded-2xl border border-primary-100/60 p-4 sm:p-5',
        'bg-primary-50/60 dark:border-primary-500/20 dark:bg-primary-500/[0.08]',
        className,
      )}
    >
      <header className="mb-3 min-w-0">
        <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-primary-600 dark:text-primary-400">
          <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
          {t('eyebrow')}
        </p>
        <h2
          id="recommended-heading"
          className="mt-1 text-lg font-semibold tracking-tight text-text sm:text-xl"
        >
          {t('heading')}
        </h2>
      </header>

      <div
        className={cn(
          'relative -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2',
        )}
      >
        {loading
          ? Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="snap-start">
                <JobCardSkeleton variant="rail" />
              </div>
            ))
          : jobs.slice(0, 8).map((job) => (
              <JobCard
                key={job.id}
                job={job}
                saved={savedIds.has(job.id)}
                onToggleSave={onToggleSave}
                variant="rail"
              />
            ))}
      </div>
    </section>
  );
}

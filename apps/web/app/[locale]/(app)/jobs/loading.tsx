import { getTranslations } from 'next-intl/server';
import { Skeleton } from '@jobmarket/ui';

export default async function JobsLoading() {
  const t = await getTranslations('jobs.list.loading');
  return (
    <div
      className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10"
      role="status"
      aria-label={t('srLabel')}
    >
      <div className="mb-6 space-y-2">
        <Skeleton width={220} height={28} />
        <Skeleton width={300} height={14} />
      </div>
      <Skeleton height={180} className="mb-8 !rounded-2xl" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8">
        <Skeleton height={520} className="hidden !rounded-2xl lg:block" />
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} height={140} className="!rounded-lg" />
          ))}
        </div>
      </div>
    </div>
  );
}

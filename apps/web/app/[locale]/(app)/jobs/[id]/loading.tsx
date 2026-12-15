import { getTranslations } from 'next-intl/server';
import { Skeleton } from '@jobmarket/ui';

export default async function JobDetailLoading() {
  const t = await getTranslations('jobs.detail.loading');
  return (
    <div
      className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10"
      role="status"
      aria-label={t('srLabel')}
    >
      <Skeleton width={140} height={16} className="mb-6 sm:mb-8" />
      <div className="rounded-2xl border border-border/60 bg-surface p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-6">
          <Skeleton width={64} height={64} className="!rounded-xl" />
          <div className="flex-1 space-y-3">
            <Skeleton width="60%" height={32} />
            <Skeleton width="40%" height={16} />
            <div className="flex gap-2 pt-1">
              <Skeleton width={64} height={22} className="!rounded-full" />
              <Skeleton width={80} height={22} className="!rounded-full" />
            </div>
          </div>
        </div>
      </div>
      <div className="mt-8 grid grid-cols-1 gap-8 lg:mt-10 lg:grid-cols-3 lg:gap-10">
        <div className="space-y-3 lg:col-span-2">
          <Skeleton variant="text" lines={8} />
        </div>
        <div className="space-y-4">
          <Skeleton height={180} className="!rounded-2xl" />
          <Skeleton height={220} className="!rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

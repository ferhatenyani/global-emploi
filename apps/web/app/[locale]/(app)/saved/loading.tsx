import { Skeleton } from '@jobmarket/ui';

export default function SavedLoading() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
      <div className="mb-8 space-y-2">
        <Skeleton width={120} height={12} />
        <Skeleton width={260} height={28} />
        <Skeleton width={200} height={14} />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} height={140} className="!rounded-lg" />
        ))}
      </div>
    </div>
  );
}

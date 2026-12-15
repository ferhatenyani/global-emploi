import { LoadingBar, Skeleton } from '@jobmarket/ui';

export default function AdminSegmentLoading() {
  return (
    <>
      <LoadingBar active className="fixed inset-x-0 top-0 z-[1000]" />
      <div
        aria-busy="true"
        aria-live="polite"
        className="mx-auto w-full max-w-6xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8"
      >
        <span className="sr-only" role="status">
          Chargement…
        </span>

        <div className="space-y-2">
          <Skeleton height={26} width={200} />
          <Skeleton height={13} width="42%" />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-border/60 bg-surface p-4"
            >
              <Skeleton height={11} width={80} />
              <Skeleton height={22} width={110} className="mt-3" />
              <Skeleton height={10} width={60} className="mt-2" />
            </div>
          ))}
        </div>

        <div className="mt-6 overflow-hidden rounded-xl border border-border/60 bg-surface">
          <div className="flex items-center justify-between border-b border-border/40 px-4 py-2.5 sm:px-5">
            <Skeleton width={110} height={12} />
            <Skeleton width={72} height={12} />
          </div>
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="flex items-center gap-3 border-t border-border/40 px-4 py-3.5 first:border-t-0 sm:gap-4 sm:px-5"
            >
              <Skeleton variant="circle" width={32} height={32} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton height={12} width={`${55 + (i % 3) * 10}%`} />
                <Skeleton height={10} width="70%" />
              </div>
              <Skeleton height={20} width={64} className="rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

import { getTranslations } from 'next-intl/server';
import { LoadingBar, Skeleton } from '@jobmarket/ui';

/**
 * Loading skeleton for any authed `(app)` route. Agent C owns the actual shell
 * (navbar, sidebar, mobile bottom nav) — we don't try to mimic its chrome here
 * because the shell stays mounted across route transitions and only the
 * children of this layout re-suspend.
 *
 * What this renders is the *content area* placeholder: a thin top progress bar
 * to signal "something is happening" and a small skeleton stack that loosely
 * matches the page-level header + list/grid pattern most authed screens use
 * (notifications feed, profile, settings). The shape is intentionally generic
 * so it never feels wrong for whichever route is in flight.
 */
export default async function AppLoading() {
  const t = await getTranslations('account.loading');
  return (
    <>
      <LoadingBar active className="fixed inset-x-0 top-0 z-[1000]" />
      <div
        aria-busy="true"
        aria-live="polite"
        className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10"
      >
        <span className="sr-only" role="status">{t('srLabel')}</span>

        {/* Page header */}
        <div className="space-y-2">
          <Skeleton height={28} width={180} />
          <Skeleton height={14} width="55%" />
        </div>

        {/* Filter strip / tabs row */}
        <div className="mt-6 flex gap-2 overflow-hidden">
          <Skeleton height={32} width={80} className="rounded-full" />
          <Skeleton height={32} width={92} className="rounded-full" />
          <Skeleton height={32} width={104} className="rounded-full" />
          <Skeleton height={32} width={72} className="rounded-full" />
        </div>

        {/* Content card stack */}
        <div className="mt-6 overflow-hidden rounded-2xl border border-border/60 bg-surface">
          <div className="border-b border-border/40 px-4 py-2.5 sm:px-5">
            <Skeleton width={92} height={11} />
          </div>
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="flex items-start gap-3 border-t border-border/40 px-4 py-4 first:border-t-0 sm:gap-4 sm:px-5"
            >
              <Skeleton variant="circle" width={36} height={36} />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Skeleton height={14} width={`${60 + (i % 3) * 10}%`} />
                  <Skeleton height={11} width={48} />
                </div>
                <Skeleton height={11} width="80%" />
                <div className="flex items-center gap-2">
                  <Skeleton height={16} width={62} className="rounded-full" />
                  <Skeleton height={11} width={56} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

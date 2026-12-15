import { getTranslations } from 'next-intl/server';
import { LoadingBar } from '@jobmarket/ui';

/**
 * Root-level loading UI. Next.js shows this during route segment transitions
 * for any page that doesn't define a closer loading.tsx.
 *
 * We use the thin indeterminate progress bar instead of a centered spinner —
 * it sits at the very top of the viewport so the previous page's content
 * remains visible underneath, which is the iOS/macOS pattern and prevents the
 * harsh "blank screen" feel that traditional spinners cause on fast networks.
 */
export default async function RootLoading() {
  const t = await getTranslations('marketing.loading');
  return (
    <>
      <LoadingBar active className="fixed inset-x-0 top-0 z-[1000]" />
      <span className="sr-only" role="status" aria-live="polite">
        {t('srLabel')}
      </span>
    </>
  );
}

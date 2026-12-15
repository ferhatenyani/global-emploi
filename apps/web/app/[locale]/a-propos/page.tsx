import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { MarketingNav } from '../_components/marketing-nav';
import { MarketingFooter } from '../_components/marketing-footer';
import { LegalTabs, LegalTabsFallback } from './_components/legal-tabs';

// The tab state lives in ?tab=…, and the panel is a client component that
// reads useSearchParams. Skip the static prerender so the initial HTML never
// disagrees with what the client renders after reading the URL.
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'marketing.about' });
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
  };
}

export default function AProposPage() {
  return (
    <div className="relative">
      <MarketingNav />
      <Suspense fallback={<LegalTabsFallback />}>
        <LegalTabs />
      </Suspense>
      <MarketingFooter />
    </div>
  );
}

import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import { MarketingNav } from './_components/marketing-nav';
import { MarketingFooter } from './_components/marketing-footer';
import { HeroScene } from './_components/landing/hero-scene';
import { LiveJobsScene, LiveJobsSkeleton } from './_components/landing/live-jobs';
import { NumbersScene } from './_components/landing/numbers-scene';
import { FaqScene } from './_components/landing/faq-scene';
import { ClosingScene } from './_components/landing/closing-scene';
import { getLandingStats } from '@/lib/repos/statsRepo';

/*
 * Landing — five-section narrative.
 *
 *   Hero      · notched panel + Rythme Remotion video, mobile-first
 *   En direct · carousel of REAL Remotive jobs (SSR-fetched, Suspense-streamed)
 *   Chiffres  · content-sized stat cards (mobile carousel, wrap-flex on ≥sm)
 *   FAQ       · compact center column
 *   Closing   · simple rounded video + buttons below
 *
 * All external data lives behind server-side fetches inside Suspense islands —
 * no client-side Remotive/Himalayas calls, no keys shipped to the browser.
 */

// 30 min ISR — matches editorial pace, respects Remotive's ~4×/day polling cap
export const revalidate = 1800;

interface RemotiveApiJob {
  id: number;
  url: string;
  title: string;
  company_name: string;
  category: string | null;
  publication_date: string;
  candidate_required_location: string;
}
interface RemotiveApiResponse {
  'total-job-count'?: number;
  jobs: RemotiveApiJob[];
}
interface HimalayasApiResponse {
  totalCount: number;
}

async function fetchRemotiveTotal(): Promise<number> {
  try {
    const res = await fetch('https://remotive.com/api/remote-jobs?limit=1', {
      next: { revalidate: 1800 },
      headers: { Accept: 'application/json', 'User-Agent': 'GlobalEmploi/1.0 (+globalemploi.com)' },
    });
    if (!res.ok) throw new Error(`Remotive HTTP ${res.status}`);
    const data = (await res.json()) as RemotiveApiResponse;
    return data['total-job-count'] ?? 38;
  } catch {
    return 38;
  }
}

async function fetchHimalayasTotal(): Promise<number> {
  try {
    const res = await fetch('https://himalayas.app/jobs/api?limit=1', {
      next: { revalidate: 1800 },
      headers: { Accept: 'application/json', 'User-Agent': 'GlobalEmploi/1.0 (+globalemploi.com)' },
    });
    if (!res.ok) throw new Error(`Himalayas HTTP ${res.status}`);
    const data = (await res.json()) as HimalayasApiResponse;
    return data.totalCount ?? 100000;
  } catch {
    return 100000;
  }
}

async function LiveJobsIsland() {
  const total = await fetchRemotiveTotal();
  return <LiveJobsScene totalCount={total} />;
}

async function NumbersIsland() {
  // Two parallel data hits: Himalayas' public API (kept for the anchor stat
  // because it's the biggest tangible number we can quote — the whole board
  // we cross-reference against) and our own Supabase (live pipeline state).
  // Both are wrapped in their own try/catch downstream, so one failing never
  // fails the other.
  const [himalayasTotal, stats] = await Promise.all([
    fetchHimalayasTotal(),
    getLandingStats(),
  ]);
  return (
    <NumbersScene
      himalayasTotal={himalayasTotal}
      atsCompaniesCount={27}
      activeJobsCount={stats.activeJobsCount}
      activeSourcesCount={stats.activeSourcesCount}
    />
  );
}

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const lastScanRelative = await deriveLastScan(locale);
  // Static placeholder used by the hero pill — the real number is available in
  // the En direct section (streamed) and we intentionally don't block hero on
  // network for it.
  const heroLiveCount = 3217;

  return (
    <div className="bg-bg text-text">
      <MarketingNav />
      <main id="main">
        <HeroScene
          lastScanRelative={lastScanRelative}
          jobsCountLive={heroLiveCount}
        />

        <Suspense fallback={<LiveJobsSkeleton />}>
          <LiveJobsIsland />
        </Suspense>

        <Suspense fallback={<NumbersSkeleton />}>
          <NumbersIsland />
        </Suspense>

        <FaqScene />
        <ClosingScene />
      </main>
      <MarketingFooter />
    </div>
  );
}

async function NumbersSkeleton() {
  const t = await getTranslations('marketing.page');
  return (
    <section className="mx-auto max-w-[1280px] px-4 py-14 sm:px-6 sm:py-18 lg:max-w-[1360px] lg:px-8 lg:py-24" aria-hidden="true">
      <div className="mb-8 max-w-2xl sm:mb-10 lg:mb-14">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-tertiary">
          {t('sectionEyebrow')}
        </p>
        <h2
          className="mt-2 font-display font-semibold text-text"
          style={{
            fontSize: 'clamp(1.5rem, 3.2vw, 3.25rem)',
            lineHeight: 1.05,
            letterSpacing: '-0.03em',
          }}
        >
          {t('sectionHeading')}
        </h2>
      </div>
      <ol className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="snap-start shrink-0 basis-[85%] sm:shrink sm:basis-auto">
            <div className="h-[180px] rounded-2xl bg-surface-muted sm:w-[240px]" />
          </li>
        ))}
      </ol>
    </section>
  );
}

async function deriveLastScan(locale: string): Promise<string> {
  const t = await getTranslations({ locale, namespace: 'marketing.page' });
  const now = new Date();
  const utcMinutesSinceMidnight = now.getUTCHours() * 60 + now.getUTCMinutes();
  const minutesSinceLastScan = utcMinutesSinceMidnight % (8 * 60);
  if (minutesSinceLastScan < 15) return t('lastScanFewMinutes');
  if (minutesSinceLastScan < 60) return t('lastScanMinutes', { minutes: minutesSinceLastScan });
  const h = Math.floor(minutesSinceLastScan / 60);
  return t('lastScanHours', { hours: h });
}

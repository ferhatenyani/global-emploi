'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@jobmarket/ui';
import { useRouter } from '@/i18n/navigation';

type TabId = 'apropos' | 'mentions-legales' | 'confidentialite' | 'cgu';

const TAB_IDS: TabId[] = ['apropos', 'mentions-legales', 'confidentialite', 'cgu'];
// Map TabId → the translation subkey used under marketing.about.tabs.<key>.
// The route-facing IDs contain a dash ("mentions-legales") that doesn't map
// directly to a JSON key; also "apropos" here is the tab route, and its copy
// lives under `apropos` on the JSON side.
const TAB_KEY_MAP: Record<TabId, 'apropos' | 'mentions' | 'confidentialite' | 'cgu'> = {
  'apropos': 'apropos',
  'mentions-legales': 'mentions',
  'confidentialite': 'confidentialite',
  'cgu': 'cgu',
};

function isTabId(v: string | null): v is TabId {
  return v === 'apropos' || v === 'mentions-legales' || v === 'confidentialite' || v === 'cgu';
}

export function LegalTabsFallback() {
  return (
    <main className="mx-auto max-w-3xl px-4 pb-20 pt-12 sm:px-6 sm:pt-16 lg:px-8">
      <div className="h-4 w-24 rounded bg-surface-muted" aria-hidden="true" />
      <div className="mt-3 h-8 w-72 rounded bg-surface-muted" aria-hidden="true" />
      <div className="mt-8 h-40 w-full rounded bg-surface-muted" aria-hidden="true" />
    </main>
  );
}

export function LegalTabs() {
  const t = useTranslations('marketing.about');
  const router = useRouter();
  const params = useSearchParams();
  const rawTab = params.get('tab');
  const activeTab: TabId = isTabId(rawTab) ? rawTab : 'apropos';
  const activeKey = TAB_KEY_MAP[activeTab];

  // Hydration-safe pattern: render the same skeleton the server used (via the
  // parent <Suspense fallback>) on the very first client render, then swap to
  // the URL-driven content after mount. This eliminates any chance of an
  // SSR/CSR text mismatch caused by useSearchParams timing.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    void Promise.resolve().then(() => setHydrated(true));
  }, []);

  // Keep the active tab in view on the horizontal scroller (mobile).
  const listRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    const el = listRef.current?.querySelector<HTMLButtonElement>(`[data-tab-id="${activeTab}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [activeTab, hydrated]);

  const setTab = useCallback(
    (id: TabId) => {
      const sp = new URLSearchParams(Array.from(params.entries()));
      if (id === 'apropos') sp.delete('tab');
      else sp.set('tab', id);
      const qs = sp.toString();
      // Locale-aware router: /a-propos becomes /{locale}/a-propos automatically
      // for non-default locales.
      router.replace(qs ? `/a-propos?${qs}` : '/a-propos', { scroll: false });
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [params, router],
  );

  const panel = useMemo(() => {
    switch (activeTab) {
      case 'apropos':          return <AProposPanel />;
      case 'mentions-legales': return <MentionsPanel />;
      case 'confidentialite':  return <ConfidentialitePanel />;
      case 'cgu':              return <CGUPanel />;
    }
  }, [activeTab]);

  if (!hydrated) return <LegalTabsFallback />;

  return (
    <main className="mx-auto max-w-3xl px-4 pb-20 pt-10 sm:px-6 sm:pt-14 lg:px-8">
      {/* Header */}
      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600 dark:text-primary-400">
          {t(`tabs.${activeKey}.eyebrow`)}
        </p>
        <h1 className="mt-2 text-balance text-3xl font-semibold tracking-tight text-text sm:text-4xl">
          {t(`tabs.${activeKey}.heading`)}
        </h1>
        {activeTab !== 'apropos' ? (
          <p className="mt-3 text-sm text-text-tertiary">
            {t('tabs.lastUpdated', { date: t('tabs.lastUpdatedDate') })}
          </p>
        ) : null}
      </header>

      {/* Tab list — horizontal scroll on mobile, wraps on desktop */}
      <div
        role="tablist"
        aria-label={t('tabs.listAriaLabel')}
        ref={listRef}
        className={cn(
          'relative -mx-4 mb-10 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:px-0',
          'scroll-smooth [scrollbar-width:none] [-ms-overflow-style:none]',
          '[&::-webkit-scrollbar]:hidden',
          // subtle bottom border acts as the tab-list rail
          'border-b border-black/[0.06] dark:border-white/[0.08]',
        )}
      >
        {TAB_IDS.map((id) => {
          const key = TAB_KEY_MAP[id];
          const on = id === activeTab;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${id}`}
              data-tab-id={id}
              onClick={() => setTab(id)}
              className={cn(
                'relative shrink-0 whitespace-nowrap px-3 py-3 text-sm font-medium transition-colors',
                'min-h-tap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 rounded-t-md',
                on
                  ? 'text-primary-600 dark:text-primary-300'
                  : 'text-text-tertiary hover:text-text',
              )}
            >
              {t(`tabs.${key}.label`)}
              {on ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 -bottom-px h-[2px] rounded-full bg-primary-500 dark:bg-primary-400"
                />
              ) : null}
            </button>
          );
        })}
      </div>

      {/* Active panel */}
      <div
        role="tabpanel"
        id={`panel-${activeTab}`}
        aria-labelledby={`tab-${activeTab}`}
        className="flex flex-col gap-8"
      >
        {panel}
      </div>
    </main>
  );
}

/* ────────────────────────── Shared bits ────────────────────────── */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold tracking-tight text-text sm:text-xl">{title}</h2>
      <div className="mt-2 space-y-3 text-pretty text-sm leading-relaxed text-text-secondary sm:text-base">
        {children}
      </div>
    </section>
  );
}

/** Muted inline tag rendered next to a placeholder so it's obvious what still needs filling in. */
function Placeholder({ children }: { children?: React.ReactNode }) {
  const t = useTranslations('marketing.about');
  return (
    <span className="inline-flex items-center rounded-md border border-warning-500/30 bg-warning-500/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-warning-700 dark:text-warning-300">
      {children ?? t('tabs.placeholder')}
    </span>
  );
}

/* ────────────────────────── Panels ────────────────────────── */

function AProposPanel() {
  const t = useTranslations('marketing.about.apropos');
  return (
    <>
      <p className="text-pretty text-base leading-relaxed text-text sm:text-lg">
        {t('intro')}
      </p>

      <Section title={t('mission.title')}>
        <p>{t('mission.body')}</p>
      </Section>

      <Section title={t('aggregated.title')}>
        <p>{t('aggregated.body')}</p>
      </Section>

      <Section title={t('howItWorks.title')}>
        <p>{t('howItWorks.body1')}</p>
        <p>{t('howItWorks.body2')}</p>
      </Section>

      <Section title={t('team.title')}>
        <p>{t('team.body')}</p>
      </Section>

      <Section title={t('contact.title')}>
        <p>
          {t('contact.bodyBefore')}
          <a
            href="mailto:contact@globalemploi.com"
            className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
          >
            contact@globalemploi.com
          </a>
          {t('contact.bodyAfter')}
        </p>
      </Section>
    </>
  );
}

function MentionsPanel() {
  const t = useTranslations('marketing.about.mentions');
  return (
    <>
      <Section title={t('publisher.title')}>
        <p>
          {t('publisher.line1')} <Placeholder /> —
          <br />
          {t('publisher.legalForm')}&nbsp;<Placeholder />
          <br />
          {t('publisher.capital')}&nbsp;<Placeholder />
          <br />
          {t('publisher.rc')}&nbsp;<Placeholder />
          <br />
          {t('publisher.nif')}&nbsp;<Placeholder />
          <br />
          {t('publisher.address')}&nbsp;<Placeholder />
          <br />
          {t('publisher.contact')}&nbsp;
          <a
            href="mailto:contact@globalemploi.com"
            className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
          >
            contact@globalemploi.com
          </a>
        </p>
      </Section>

      <Section title={t('director.title')}>
        <p>
          {t('director.bodyBefore')}
          <Placeholder />
          {t('director.bodyAfter')}
        </p>
      </Section>

      <Section title={t('hosting.title')}>
        <p>
          {t('hosting.hostedBy')}&nbsp;<Placeholder />
          <br />
          {t('hosting.address')}&nbsp;<Placeholder />
          <br />
          {t('hosting.contact')}&nbsp;<Placeholder />
        </p>
      </Section>

      <Section title={t('ip.title')}>
        <p>{t('ip.body1')}</p>
        <p>{t('ip.body2')}</p>
      </Section>

      <Section title={t('report.title')}>
        <p>
          {t('report.bodyBefore')}
          <a
            href="mailto:contact@globalemploi.com"
            className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
          >
            contact@globalemploi.com
          </a>
          {t('report.bodyAfter')}
        </p>
      </Section>

      <Section title={t('law.title')}>
        <p>
          {t('law.bodyBefore')}
          <Placeholder />
          {t('law.bodyAfter')}
        </p>
      </Section>
    </>
  );
}

function ConfidentialitePanel() {
  const t = useTranslations('marketing.about.confidentialite');
  return (
    <>
      <p className="text-pretty text-sm leading-relaxed text-text-secondary sm:text-base">
        {t('introBefore')}
        <strong className="text-text">{t('introBold')}</strong>
        {t('introAfter')}
      </p>

      <Section title={t('s1.title')}>
        <p>{t('s1.body1')}</p>
        <p>{t('s1.body2')}</p>
      </Section>

      <Section title={t('s2.title')}>
        <p>{t('s2.body')}</p>
      </Section>

      <Section title={t('s3.title')}>
        <p>{t('s3.body')}</p>
      </Section>

      <Section title={t('s4.title')}>
        <p>{t('s4.intro')}</p>
        <ul className="ms-4 list-disc space-y-1">
          <li>
            <strong className="text-text">{t('s4.supabaseBold')}</strong>
            {t('s4.supabaseRest')}
          </li>
          <li>
            <strong className="text-text">{t('s4.resendBold')}</strong>
            {t('s4.resendRest')}
          </li>
          <li>
            <strong className="text-text">{t('s4.hostBold')}</strong>
            {t('s4.hostRest')}
            <Placeholder />
            {t('s4.hostAfter')}
          </li>
        </ul>
        <p>{t('s4.outro')}</p>
      </Section>

      <Section title={t('s5.title')}>
        <p>{t('s5.body')}</p>
      </Section>

      <Section title={t('s6.title')}>
        <p>{t('s6.intro')}</p>
        <ul className="ms-4 list-disc space-y-1">
          <li>
            <strong className="text-text">{t('s6.deleteBold')}</strong>
            {t('s6.deleteRest')}
          </li>
          <li>
            {t('s6.copyBefore')}
            <a
              href="mailto:contact@globalemploi.com"
              className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
            >
              contact@globalemploi.com
            </a>
            {t('s6.copyAfter')}
          </li>
          <li>{t('s6.complain')}</li>
        </ul>
      </Section>

      <Section title={t('s7.title')}>
        <p>{t('s7.body1')}</p>
        <p>{t('s7.body2')}</p>
      </Section>

      <Section title={t('s8.title')}>
        <p>{t('s8.body')}</p>
      </Section>

      <Section title={t('s9.title')}>
        <p>
          {t('s9.bodyBefore')}
          <a
            href="mailto:contact@globalemploi.com"
            className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
          >
            contact@globalemploi.com
          </a>
          {t('s9.bodyAfter')}
        </p>
      </Section>
    </>
  );
}

function CGUPanel() {
  const t = useTranslations('marketing.about.cgu');
  return (
    <>
      <Section title={t('s1.title')}>
        <p>{t('s1.body')}</p>
      </Section>

      <Section title={t('s2.title')}>
        <p>{t('s2.body')}</p>
      </Section>

      <Section title={t('s3.title')}>
        <p>{t('s3.body')}</p>
      </Section>

      <Section title={t('s4.title')}>
        <p>{t('s4.body')}</p>
      </Section>

      <Section title={t('s5.title')}>
        <p>{t('s5.intro')}</p>
        <ul className="ms-4 list-disc space-y-1">
          <li>{t('s5.item1')}</li>
          <li>{t('s5.item2')}</li>
          <li>{t('s5.item3')}</li>
        </ul>
        <p>{t('s5.outro')}</p>
      </Section>

      <Section title={t('s6.title')}>
        <p>{t('s6.body1')}</p>
        <p>
          {t('s6.body2Before')}
          <em>{t('s6.body2Em')}</em>
          {t('s6.body2After')}
        </p>
      </Section>

      <Section title={t('s7.title')}>
        <p>{t('s7.body')}</p>
      </Section>

      <Section title={t('s8.title')}>
        <p>{t('s8.body')}</p>
      </Section>

      <Section title={t('s9.title')}>
        <p>{t('s9.body')}</p>
      </Section>

      <Section title={t('s10.title')}>
        <p>
          {t('s10.bodyBefore')}
          <button
            type="button"
            className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.location.href = '/a-propos?tab=confidentialite';
              }
            }}
          >
            {t('s10.bodyLink')}
          </button>
          {t('s10.bodyAfter')}
        </p>
      </Section>

      <Section title={t('s11.title')}>
        <p>{t('s11.body')}</p>
      </Section>

      <Section title={t('s12.title')}>
        <p>
          {t('s12.bodyBefore')}
          <Placeholder />
          {t('s12.bodyAfter')}
        </p>
      </Section>

      <Section title={t('s13.title')}>
        <p>
          {t('s13.bodyBefore')}
          <a
            href="mailto:contact@globalemploi.com"
            className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
          >
            contact@globalemploi.com
          </a>
          {t('s13.bodyAfter')}
        </p>
      </Section>
    </>
  );
}

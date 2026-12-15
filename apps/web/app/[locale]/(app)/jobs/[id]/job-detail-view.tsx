'use client';
/**
 * /jobs/[id] — job detail.
 *
 *  - Two-column on desktop (≥lg): main 2/3 + sticky sidebar 1/3
 *  - Single column on mobile with a fixed bottom action bar [Save] [Apply]
 *  - Hides the global mobile bottom-nav so the action bar gets primacy
 *  - 404 + error states with explicit recovery paths
 *  - "Similar jobs" rail at the bottom
 */
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Building2,
  Clock,
  ExternalLink,
  Languages,
  MapPin,
  RotateCcw,
  SearchX,
  Share2,
  Tag,
  Wallet,
} from 'lucide-react';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations, useFormatter, useNow } from 'next-intl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  IconButton,
  Skeleton,
  cn,
  useToast,
} from '@jobmarket/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { jobRepo, userRepo } from '@/lib/repos';
import type { JobView } from '@jobmarket/types';
import { JobCard } from '../../_components/job-card';
import {
  contractLabel,
  formatLocation,
  externalLinkRel,
  formatSalaryRangeFull,
  paragraphsFromDescription,
  remoteLabel,
  safeExternalUrl,
  sourceLabel,
  toDate,
} from '../../_lib/format';
import { useHideMobileBottomNav } from '../../_lib/layout-chrome';

interface MetadataRowProps {
  icon: typeof Tag;
  label: string;
  value: string;
  /** Brand tone for the value pill. Defaults to neutral gray. */
  tone?: 'primary' | 'secondary' | 'accent' | 'default';
  /** Render value in a monospace-ish tight pill (for IDs / codes). */
  mono?: boolean;
}

// Tone classes for the value pill. Kept inline so the file is self-contained
// (matches the tri-color badge conventions used on the job card + header).
const METADATA_TONE_CLASSES: Record<NonNullable<MetadataRowProps['tone']>, string> = {
  primary:
    'bg-primary-50 text-primary-700 border-primary-100 dark:bg-primary-500/10 dark:text-primary-300 dark:border-primary-500/20',
  secondary:
    'bg-secondary-50 text-secondary-700 border-secondary-100 dark:bg-secondary-500/10 dark:text-secondary-300 dark:border-secondary-500/20',
  accent:
    'bg-accent-50 text-accent-700 border-accent-100 dark:bg-accent-500/10 dark:text-accent-300 dark:border-accent-500/20',
  default:
    'bg-surface-muted text-text-secondary border-border',
};

function MetadataRow({ icon: Icon, label, value, tone = 'default', mono = false }: MetadataRowProps) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="inline-flex items-center gap-1.5 pt-1 text-xs text-text-tertiary">
        <Icon aria-hidden="true" className="h-3.5 w-3.5" />
        {label}
      </span>
      <span
        className={cn(
          'inline-flex max-w-[65%] items-center rounded-full border px-2.5 py-1 text-end text-xs font-medium leading-tight',
          METADATA_TONE_CLASSES[tone],
          mono && 'font-mono text-[11px] tracking-tight',
        )}
      >
        <span className="truncate">{value}</span>
      </span>
    </div>
  );
}

function HeaderSkeleton() {
  return (
    <div className="rounded-2xl border border-border/60 bg-surface p-6 sm:p-8 lg:p-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
        <Skeleton variant="rect" width={64} height={64} className="!rounded-lg" />
        <div className="flex-1 space-y-3">
          <Skeleton width="60%" height={28} />
          <Skeleton width="40%" height={18} />
          <div className="flex gap-2 pt-2">
            <Skeleton width={64} height={22} className="!rounded-full" />
            <Skeleton width={80} height={22} className="!rounded-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

function BodySkeleton() {
  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-10">
      <div className="space-y-3 lg:col-span-2">
        <Skeleton variant="text" lines={6} />
        <Skeleton variant="text" lines={5} />
      </div>
      <div className="space-y-4">
        <Skeleton height={140} className="!rounded-2xl" />
        <Skeleton height={180} className="!rounded-2xl" />
      </div>
    </div>
  );
}

export function JobDetailView() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const toast = useToast();
  const t = useTranslations('jobs.detail');
  const tFilters = useTranslations('jobs.filters');
  const tFormat = useTranslations('jobs.format');
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const locale = useLocale();
  const id = params?.id ?? '';

  const [job, setJob] = useState<JobView | null>(null);
  const [similar, setSimilar] = useState<JobView[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  useHideMobileBottomNav(true);

  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const result = await jobRepo.byId(id);
      if (reqId !== reqIdRef.current) return;
      if (!result) {
        setNotFound(true);
        setJob(null);
        setSimilar([]);
      } else {
        setJob(result);
        // Similar = same category, exclude self, sorted by recency.
        const list = await jobRepo.list({
          filters: { query: result.category ?? undefined },
          sort: { by: 'posted_date', direction: 'desc' },
          page: 1,
          pageSize: 8,
        });
        if (reqId !== reqIdRef.current) return;
        const filtered = list.items.filter((j) => j.id !== result.id).slice(0, 3);
        setSimilar(filtered);
      }
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setError(t('error.description'));
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, [load]);

  // Resolve user id, then hydrate the saved set for similar-job cards and the
  // main save button.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const u = await userRepo.currentUser();
        if (!active) return;
        setUserId(u.id);
        const saved = await jobRepo.savedFor(u.id);
        if (!active) return;
        setSavedIds(new Set(saved.map((j) => j.id)));
      } catch {
        // non-blocking
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const isSaved = job ? savedIds.has(job.id) : false;

  // Scheme-gated apply link. `source_url` is third-party data; only http(s) URLs
  // are safe to hand to <a href>/window.open (React does not sanitize href).
  const applyUrl = useMemo(() => safeExternalUrl(job?.source_url), [job]);

  const handleToggleSave = useCallback(
    async (target: JobView, willSave: boolean) => {
      if (!userId) return;
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (willSave) next.add(target.id);
        else next.delete(target.id);
        return next;
      });
      try {
        if (willSave) {
          await jobRepo.save(userId, target.id);
          toast.show({
            title: t('toast.saved'),
            description: target.title,
            variant: 'success',
            durationMs: 2200,
          });
        } else {
          await jobRepo.unsave(userId, target.id);
          toast.show({
            title: t('toast.unsaved'),
            description: target.title,
            durationMs: 2200,
          });
        }
      } catch (err) {
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (willSave) next.delete(target.id);
          else next.add(target.id);
          return next;
        });
        toast.show({
          title: t('toast.error'),
          description: t('toast.errorDescription'),
          variant: 'error',
        });
      }
    },
    [toast, userId, t],
  );

  const handleApply = useCallback(() => {
    if (!job || !applyUrl) {
      toast.show({
        title: t('toast.linkUnavailable'),
        description: t('toast.linkUnavailableDescription'),
        variant: 'warning',
      });
      return;
    }
    window.open(applyUrl, '_blank', 'noopener,noreferrer');
    toast.show({
      title: t('toast.openingOn', { source: sourceLabel(job.source_name) }),
      description: t('toast.goodLuck'),
      variant: 'info',
      durationMs: 2500,
    });
  }, [job, applyUrl, toast, t]);

  const handleShare = useCallback(async () => {
    if (!job) return;
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const shareData = {
      title: t('share.titleTemplate', {
        title: job.title,
        company: job.company ?? t('share.defaultCompany'),
      }),
      text: t('share.textTemplate', { title: job.title }),
      url,
    };
    try {
      const nav = typeof navigator !== 'undefined' ? (navigator as Navigator) : null;
      if (nav && 'share' in nav && typeof (nav as Navigator & { share?: (d: ShareData) => Promise<void> }).share === 'function') {
        await (nav as Navigator & { share: (data: ShareData) => Promise<void> }).share(shareData);
        return;
      }
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(url);
        toast.show({
          title: t('toast.linkCopied'),
          description: t('toast.linkCopiedDescription'),
          variant: 'success',
          durationMs: 2200,
        });
      }
    } catch (err) {
      // user cancelled or unavailable — silently ignore
    }
  }, [job, toast, t]);

  const headerInfo = useMemo(() => {
    if (!job) return null;
    const postedDate = toDate(job.posted_date);
    const contractKey = contractLabel(job.contract_type);
    const remoteKey = remoteLabel(job.is_remote);
    const periodSuffix = job.salary_period ? `/${t(`period.${job.salary_period}`)}` : '';
    return {
      location: formatLocation(job, {
        remoteLabel: tFormat('locationRemote'),
        unknownLabel: tFormat('locationUnknown'),
      }),
      contract: contractKey ? tFilters(`contract.${contractKey}`) : null,
      remote: remoteKey ? tFilters(`remote.${remoteKey}`) : null,
      relative: postedDate ? format.relativeTime(postedDate, now) : null,
      absolute: postedDate ? format.dateTime(postedDate, { dateStyle: 'long' }) : null,
      salary: formatSalaryRangeFull(
        job.salary_min,
        job.salary_max,
        job.salary_currency,
        job.salary_period,
        { locale, periodSuffix },
      ),
      source: sourceLabel(job.source_name),
    };
  }, [job, t, tFilters, tFormat, format, now, locale]);

  // ---------- States ----------

  if (notFound) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <Link
          href="/jobs"
          className="mb-8 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
          {t('back')}
        </Link>
        <EmptyState
          icon={<SearchX />}
          title={t('notFound.title')}
          description={t('notFound.description')}
          action={
            <Button variant="primary" onClick={() => router.push('/jobs')}>
              {t('notFound.cta')}
            </Button>
          }
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6 sm:py-16">
        <Link
          href="/jobs"
          className="mb-8 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
          {t('back')}
        </Link>
        <EmptyState
          icon={<AlertCircle />}
          title={t('error.title')}
          description={error}
          action={
            <Button
              variant="secondary"
              leftIcon={<RotateCcw className="h-4 w-4" />}
              onClick={load}
            >
              {t('error.retry')}
            </Button>
          }
        />
      </div>
    );
  }

  // ---------- Layout ----------

  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 py-6 pb-32 sm:px-6 sm:py-8 lg:px-8 lg:py-10 lg:pb-10">
        <Link
          href="/jobs"
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-text-secondary hover:text-text sm:mb-8"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
          {t('back')}
        </Link>

        {/* Header */}
        {loading || !job || !headerInfo ? (
          <HeaderSkeleton />
        ) : (
          <header className="rounded-2xl border border-border/60 bg-surface p-6 sm:p-8 lg:p-10">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:gap-6">
              <Avatar
                size="xl"
                name={job.company ?? '?'}
                alt={job.company ?? t('companyAlt')}
                className="!rounded-xl"
              />
              <div className="min-w-0 flex-1 space-y-3">
                <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl lg:text-4xl">
                  {job.title}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
                  {job.company ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-text">
                      <Building2 aria-hidden="true" className="h-4 w-4 text-text-tertiary" />
                      {job.company}
                    </span>
                  ) : null}
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin aria-hidden="true" className="h-4 w-4 text-text-tertiary" />
                    {headerInfo.location}
                  </span>
                  {headerInfo.relative ? (
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock aria-hidden="true" className="h-4 w-4 text-text-tertiary" />
                      {headerInfo.relative}
                    </span>
                  ) : null}
                </div>
                {/* Header pill row — same tri-color mapping as job-card
                    BadgesRow so the badges keep meaning across list→detail:
                    contract=primary blue, remote=secondary green (fully
                    remote only), language=accent amber. "via source" stays
                    neutral — it's provenance, not an attribute of the job. */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {headerInfo.contract ? (
                    <Badge variant="primary" size="md">
                      {headerInfo.contract}
                    </Badge>
                  ) : null}
                  {headerInfo.remote ? (
                    <Badge
                      variant={job.is_remote === 'remote' ? 'secondary' : 'default'}
                      size="md"
                    >
                      {headerInfo.remote}
                    </Badge>
                  ) : null}
                  {job.language ? (
                    <Badge variant="accent" size="md">
                      {job.language.toUpperCase()}
                    </Badge>
                  ) : null}
                  {applyUrl ? (
                    <a
                      href={applyUrl}
                      target="_blank"
                      rel={externalLinkRel(job?.source_name)}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-surface hover:text-text"
                    >
                      {t('viaSource', { source: headerInfo.source })}
                      <ExternalLink aria-hidden="true" className="h-3 w-3" />
                    </a>
                  ) : (
                    <Badge variant="default" size="md">
                      {t('viaSource', { source: headerInfo.source })}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          </header>
        )}

        {/* Body grid */}
        {loading || !job || !headerInfo ? (
          <div className="mt-8 lg:mt-10">
            <BodySkeleton />
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-8 lg:mt-10 lg:grid-cols-3 lg:gap-10">
            {/* Main column */}
            <div className="min-w-0 space-y-8 lg:col-span-2">
              <section aria-labelledby="description-heading">
                <h2
                  id="description-heading"
                  className="mb-4 text-lg font-semibold tracking-tight text-text"
                >
                  {t('descriptionHeading')}
                </h2>
                {job.description ? (
                  <div className="max-w-prose space-y-4 text-[15px] leading-[1.7] text-text-secondary">
                    {paragraphsFromDescription(job.description).map((p, i) => (
                      <p key={i} className="whitespace-pre-line">
                        {p}
                      </p>
                    ))}
                  </div>
                ) : (
                  <Card variant="outline" padding="md">
                    <CardBody>
                      {t('descriptionUnavailable')}
                      {applyUrl ? (
                        <>
                          {' '}
                          <a
                            href={applyUrl}
                            target="_blank"
                            rel={externalLinkRel(job?.source_name)}
                            className="font-medium text-primary-600 hover:underline dark:text-primary-400"
                          >
                            {t('viewOnSource', { source: headerInfo.source })}
                          </a>
                        </>
                      ) : null}
                    </CardBody>
                  </Card>
                )}
              </section>
            </div>

            {/* Sidebar */}
            <aside className="space-y-4 lg:sticky lg:top-[80px] lg:self-start">
              {/* Salary + Apply card */}
              <Card variant="elevated" padding="lg">
                <CardBody className="space-y-5 text-text-secondary">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                      {t('salaryLabel')}
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-text">
                      {headerInfo.salary ?? t('salaryToDiscuss')}
                    </p>
                    {job.salary_currency ? (
                      <p className="text-xs text-text-tertiary">
                        {job.salary_currency.toUpperCase()}
                        {job.salary_period
                          ? ` · ${t('salaryPer', { period: t(`period.${job.salary_period}`) })}`
                          : ''}
                      </p>
                    ) : null}
                  </div>
                  <div className="hidden flex-col gap-2 lg:flex">
                    <Button
                      variant="primary"
                      size="lg"
                      block
                      rightIcon={<ExternalLink className="h-4 w-4" />}
                      onClick={handleApply}
                    >
                      {t('applyOn', { source: headerInfo.source })}
                    </Button>
                    <div className="flex gap-2">
                      {/* Save button always signals its affordance in brand
                          green. Unsaved = outlined (transparent fill, green
                          ring + green text). Saved = solid green fill with
                          white text — the affirmation. Matches the bookmark
                          icon on job cards. */}
                      <Button
                        variant={isSaved ? 'success' : 'secondary'}
                        size="md"
                        block
                        leftIcon={
                          isSaved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />
                        }
                        onClick={() => handleToggleSave(job, !isSaved)}
                        className={cn(
                          !isSaved &&
                            'border-secondary-500/60 text-secondary-700 hover:bg-secondary-500/10 hover:text-secondary-800 dark:border-secondary-500/50 dark:text-secondary-300 dark:hover:bg-secondary-500/15',
                        )}
                      >
                        {isSaved ? t('saved') : t('save')}
                      </Button>
                      <IconButton
                        aria-label={t('shareAria')}
                        variant="secondary"
                        size="md"
                        onClick={handleShare}
                      >
                        <Share2 />
                      </IconButton>
                    </div>
                  </div>
                </CardBody>
              </Card>

              {/* Metadata */}
              <Card variant="outline" padding="lg">
                <CardBody className="space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">
                    {t('detailsHeading')}
                  </p>
                  {/* All rows render as tri-color pills. Tone maps to
                      meaning: Source/Catégorie = primary blue (identity /
                      classification), Langue = accent amber (an attribute the
                      user filters on), Salaire = accent amber (money = warm
                      spotlight), Publié = default gray (a date, not an
                      attribute), Référence = default with monospace (it's
                      an ID, not a semantic tag). */}
                  <div className="space-y-2.5">
                    <MetadataRow icon={Building2} label={t('meta.source')} value={headerInfo.source} tone="primary" />
                    <MetadataRow
                      icon={Tag}
                      label={t('meta.reference')}
                      value={
                        job.source_external_id.length > 24
                          ? `${job.source_external_id.slice(0, 24)}…`
                          : job.source_external_id
                      }
                      mono
                    />
                    {job.category ? (
                      <MetadataRow icon={Tag} label={t('meta.category')} value={job.category} tone="primary" />
                    ) : null}
                    {job.language ? (
                      <MetadataRow
                        icon={Languages}
                        label={t('meta.language')}
                        value={
                          job.language.toUpperCase() === 'FR'
                            ? t('languageValue.fr')
                            : t('languageValue.en')
                        }
                        tone="accent"
                      />
                    ) : null}
                    {headerInfo.absolute ? (
                      <MetadataRow icon={Clock} label={t('meta.postedOn')} value={headerInfo.absolute} />
                    ) : null}
                    {headerInfo.salary ? (
                      <MetadataRow icon={Wallet} label={t('meta.salary')} value={headerInfo.salary} tone="accent" />
                    ) : null}
                  </div>
                </CardBody>
              </Card>
            </aside>
          </div>
        )}

        {/* Similar jobs */}
        {!loading && job && similar.length > 0 ? (
          <section aria-labelledby="similar-heading" className="mt-12 lg:mt-16">
            <h2
              id="similar-heading"
              className="mb-4 text-lg font-semibold tracking-tight text-text sm:text-xl"
            >
              {t('similarHeading')}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {similar.map((s) => (
                <JobCard
                  key={s.id}
                  job={s}
                  saved={savedIds.has(s.id)}
                  onToggleSave={handleToggleSave}
                  variant="compact"
                  hideSaveAction
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>

      {/* Mobile fixed action bar */}
      {job && !loading ? (
        <div
          className="fixed inset-x-0 bottom-0 z-fixed border-t border-border bg-bg/90 backdrop-blur lg:hidden"
          style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 0px), 8px)' }}
        >
          <div className="mx-auto flex max-w-3xl items-center gap-2 px-4 py-3">
            {/* Mirrors the desktop sidebar save button: unsaved = outlined
                in brand green, saved = solid green fill with white icon. */}
            <IconButton
              aria-label={isSaved ? t('unsaveAria') : t('saveAria')}
              variant="ghost"
              size="lg"
              onClick={() => handleToggleSave(job, !isSaved)}
              className={cn(
                'transition-colors',
                isSaved
                  ? 'bg-secondary-500 text-white shadow-xs hover:bg-secondary-600'
                  : 'bg-transparent text-secondary-700 ring-1 ring-secondary-500/60 hover:bg-secondary-500/10 dark:text-secondary-300 dark:ring-secondary-500/50',
              )}
            >
              {isSaved ? <BookmarkCheck /> : <Bookmark />}
            </IconButton>
            <IconButton
              aria-label={t('shareJobAria')}
              variant="secondary"
              size="lg"
              onClick={handleShare}
            >
              <Share2 />
            </IconButton>
            <Button
              variant="primary"
              size="lg"
              className="flex-1"
              rightIcon={<ExternalLink className="h-4 w-4" />}
              onClick={handleApply}
            >
              {t('apply')}
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}


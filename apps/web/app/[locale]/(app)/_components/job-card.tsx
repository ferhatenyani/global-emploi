'use client';
/**
 * Job card used in the /jobs feed (list + grid views), the recommended rail,
 * the /saved page, and "similar jobs" on the detail page. The variant prop
 * controls layout density.
 */
import { Bookmark, BookmarkCheck, BookmarkX, Clock, MapPin } from 'lucide-react';
import { useLocale, useTranslations, useFormatter, useNow } from 'next-intl';
import { type MouseEvent, type ReactNode } from 'react';
import {
  Avatar,
  Badge,
  Card,
  IconButton,
  cn,
} from '@jobmarket/ui';
import { Link } from '@/i18n/navigation';
import type { JobView } from '@jobmarket/types';
import {
  contractLabel,
  formatLocation,
  formatSalaryRange,
  remoteLabel,
  sourceLabel,
  toDate,
} from '../_lib/format';

export type JobCardVariant = 'list' | 'grid' | 'rail' | 'compact';

export interface JobCardProps {
  job: JobView;
  saved: boolean;
  onToggleSave: (job: JobView, willSave: boolean) => void;
  variant?: JobCardVariant;
  /** Render an "unsave" trash-style action instead of bookmark (used by /saved). */
  destructiveRemove?: boolean;
  /** Hide the save button (e.g. similar jobs in detail page). */
  hideSaveAction?: boolean;
  className?: string;
}

interface SaveActionProps {
  saved: boolean;
  onClick: (e: MouseEvent<HTMLButtonElement>) => void;
  destructive?: boolean;
}

function SaveAction({ saved, onClick, destructive }: SaveActionProps) {
  const t = useTranslations('jobs.card');
  const label = destructive
    ? t('removeAria')
    : saved
      ? t('unsaveAria')
      : t('saveAria');
  const Icon = destructive ? BookmarkX : saved ? BookmarkCheck : Bookmark;

  // Save button is ALWAYS visible on every card (no hover reveal). Two states:
  //  - Unsaved:  transparent fill, green ring + green icon (the "surroundings"
  //              are green so the affordance is obvious without shouting).
  //  - Saved:    solid green fill + white icon (fully green — the affirmation).
  // Destructive (from the /saved page): red hover, unchanged.
  return (
    <IconButton
      aria-label={label}
      variant="ghost"
      size="sm"
      onClick={onClick}
      className={cn(
        'relative z-10 transition-colors',
        destructive
          ? 'text-text-secondary hover:bg-error-500/10 hover:text-error-600'
          : saved
            ? 'bg-secondary-500 text-white shadow-xs hover:bg-secondary-600'
            : 'bg-transparent text-secondary-600 ring-1 ring-secondary-500/60 hover:bg-secondary-500/10 hover:text-secondary-700 dark:text-secondary-400 dark:ring-secondary-500/50',
      )}
    >
      <Icon />
    </IconButton>
  );
}

function MetaRow({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-text-secondary',
        className,
      )}
    >
      {children}
    </div>
  );
}

function BadgesRow({ job, dense }: { job: JobView; dense?: boolean }) {
  const t = useTranslations('jobs');
  const contract = contractLabel(job.contract_type);
  const remote = remoteLabel(job.is_remote);
  // Tri-color mapping — each attribute owns one brand tone so the pill row
  // reads at a glance instead of as a wall of gray:
  //   contract = primary blue     ("what kind of job")
  //   remote   = secondary green when fully remote ("this is a plus"),
  //              default gray for hybrid/onsite so the green stays meaningful
  //   language = accent amber     ("heads up, this attribute matters to you")
  // When contract/remote are unknown (many sources leave these null), we
  // still render a muted "Non précisé" pill so the row always has structure
  // and cards don't collapse to a single lonely pill.
  return (
    <div className={cn('flex flex-wrap items-center gap-1.5', dense && 'gap-1')}>
      {contract ? (
        <Badge variant="primary" size="sm">
          {t(`filters.contract.${contract}`)}
        </Badge>
      ) : (
        <Badge variant="default" size="sm">
          {t('card.contractUnknown')}
        </Badge>
      )}
      {remote ? (
        <Badge variant={job.is_remote === 'remote' ? 'secondary' : 'default'} size="sm">
          {t(`filters.remote.${remote}`)}
        </Badge>
      ) : (
        <Badge variant="default" size="sm">
          {t('card.remoteUnknown')}
        </Badge>
      )}
      {job.language ? (
        <Badge variant="accent" size="sm">
          {job.language.toUpperCase()}
        </Badge>
      ) : null}
    </div>
  );
}

function PostedDate({ iso }: { iso: string | null }) {
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const date = toDate(iso);
  if (!date) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs text-text-tertiary tabular-nums">
      <Clock aria-hidden="true" className="h-3 w-3" />
      {format.relativeTime(date, now)}
    </span>
  );
}

// Small tri-color pill helpers used across every card variant so location /
// salary / source read as tags instead of gray text. Icon inline, tokens
// resolved from the palette so the whole app stays theme-consistent.
function LocationPill({ location }: { location: string }) {
  if (!location) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-secondary-100 bg-secondary-50 px-2 py-0.5 text-[11px] font-medium text-secondary-700 dark:border-secondary-500/20 dark:bg-secondary-500/10 dark:text-secondary-300">
      <MapPin aria-hidden="true" className="h-3 w-3" />
      <span className="truncate">{location}</span>
    </span>
  );
}
function SalaryPill({ salary }: { salary: string | null }) {
  const t = useTranslations('jobs.card');
  return (
    <span className="inline-flex items-center rounded-full border border-accent-100 bg-accent-50 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-accent-700 dark:border-accent-500/20 dark:bg-accent-500/10 dark:text-accent-300">
      {salary ?? t('salaryToDiscuss')}
    </span>
  );
}
function SourcePill({ source }: { source: string }) {
  const t = useTranslations('jobs.card');
  return (
    <span className="inline-flex items-center rounded-full border border-primary-100 bg-primary-50 px-2 py-0.5 text-[11px] font-medium text-primary-700 dark:border-primary-500/20 dark:bg-primary-500/10 dark:text-primary-300">
      {t('viaSource', { source })}
    </span>
  );
}

export function JobCard({
  job,
  saved,
  onToggleSave,
  variant = 'list',
  destructiveRemove,
  hideSaveAction,
  className,
}: JobCardProps) {
  const t = useTranslations('jobs');
  const locale = useLocale();
  const href = `/jobs/${job.id}`;
  const location = formatLocation(job, {
    remoteLabel: t('format.locationRemote'),
    unknownLabel: t('format.locationUnknown'),
  });
  const periodSuffix = job.salary_period
    ? `/${t(`detail.period.${job.salary_period}`)}`
    : '';
  const salary = formatSalaryRange(
    job.salary_min,
    job.salary_max,
    job.salary_currency,
    job.salary_period,
    { locale, periodSuffix },
  );
  const source = sourceLabel(job.source_name);
  const companyFallback = t('card.companyFallback');
  const companyAlt = t('card.companyAvatarAlt');
  const isRail = variant === 'rail';
  const isGrid = variant === 'grid';
  const isCompact = variant === 'compact';

  const handleSaveClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    onToggleSave(job, !saved);
  };

  // RAIL: horizontal scroll card. Fixed width + height across the rail so the
  // whole row reads as a uniform grid regardless of title/company length;
  // every text field truncates with an ellipsis to keep the height stable.
  // Skip Card's `interactive` here — its lift + shadow-md jump reads too strong
  // against the muted rail bg. We apply a softer hover (border tint only).
  if (isRail) {
    return (
      <Card
        variant="elevated"
        padding="none"
        className={cn(
          'group/jobcard relative flex h-[210px] w-[280px] shrink-0 flex-col snap-start overflow-hidden',
          'transition-colors duration-fast ease-standard hover:border-border focus-within:ring-2 focus-within:ring-primary-500/20',
          'sm:h-[220px] sm:w-[320px]',
          className,
        )}
      >
        <Link
          href={href}
          className="flex h-full min-w-0 flex-col gap-2 p-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 rounded-lg"
        >
          <div className="flex min-w-0 items-start gap-3">
            <Avatar
              size="md"
              name={job.company ?? '?'}
              alt={job.company ?? companyAlt}
              className="!rounded-lg"
            />
            <div className={cn('min-w-0 flex-1', !hideSaveAction && 'pe-9')}>
              <p className="line-clamp-2 text-sm font-semibold leading-snug text-text">
                {job.title}
              </p>
              <p className="mt-0.5 truncate text-xs text-text-secondary">
                {job.company ?? companyFallback}
              </p>
            </div>
          </div>
          <div className="flex min-w-0 items-center">
            <LocationPill location={location} />
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <BadgesRow job={job} dense />
            <SalaryPill salary={salary} />
          </div>
          <div className="mt-auto flex min-w-0 items-center justify-between gap-1.5 pt-1">
            <SourcePill source={source} />
            <PostedDate iso={job.posted_date} />
          </div>
        </Link>
        {!hideSaveAction ? (
          <div className="absolute end-2 top-2">
            <SaveAction
              saved={saved}
              onClick={handleSaveClick}
              destructive={destructiveRemove}
            />
          </div>
        ) : null}
      </Card>
    );
  }

  // COMPACT: used for "similar jobs" — borderless, lighter.
  if (isCompact) {
    return (
      <Card
        interactive
        variant="outline"
        padding="none"
        className={cn('group/jobcard relative', className)}
      >
        <Link
          href={href}
          className="flex flex-col gap-2 rounded-lg p-4 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
        >
          <div className="flex items-start gap-3">
            <Avatar size="sm" name={job.company ?? '?'} className="!rounded-md" />
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-sm font-semibold text-text">{job.title}</p>
              <p className="mt-0.5 truncate text-xs text-text-secondary">
                {job.company ?? companyAlt}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <LocationPill location={location} />
            <SalaryPill salary={salary} />
          </div>
          <div className="flex items-center justify-between gap-1.5">
            <SourcePill source={source} />
            <PostedDate iso={job.posted_date} />
          </div>
        </Link>
      </Card>
    );
  }

  // GRID: stacked layout.
  if (isGrid) {
    return (
      <Card
        interactive
        variant="elevated"
        padding="none"
        className={cn('group/jobcard relative flex h-full flex-col', className)}
      >
        <Link
          href={href}
          className="flex h-full flex-col gap-3 p-5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 rounded-lg"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <Avatar size="lg" name={job.company ?? '?'} className="!rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-text">
                  {job.title}
                </p>
                <p className="mt-1 truncate text-sm text-text-secondary">
                  {job.company ?? companyFallback}
                </p>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <LocationPill location={location} />
          </div>
          {job.description ? (
            <p className="line-clamp-3 text-sm leading-relaxed text-text-secondary">
              {job.description}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-1.5">
            <BadgesRow job={job} />
            <SalaryPill salary={salary} />
          </div>
          <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/60 pt-3">
            <SourcePill source={source} />
            <PostedDate iso={job.posted_date} />
          </div>
        </Link>
        {!hideSaveAction ? (
          <div className="absolute end-3 top-3">
            <SaveAction
              saved={saved}
              onClick={handleSaveClick}
              destructive={destructiveRemove}
            />
          </div>
        ) : null}
      </Card>
    );
  }

  // LIST: default horizontal-rich layout
  return (
    <Card
      interactive
      variant="elevated"
      padding="none"
      className={cn('group/jobcard relative', className)}
    >
      <Link
        href={href}
        className="flex flex-col gap-3 rounded-lg p-4 sm:flex-row sm:items-start sm:gap-4 sm:p-5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
      >
        <Avatar
          size="lg"
          name={job.company ?? '?'}
          className="!rounded-lg shrink-0"
          alt={job.company ?? companyAlt}
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold leading-snug text-text">{job.title}</h3>
            <MetaRow className="mt-1 gap-1.5">
              <span className="truncate font-medium text-text">
                {job.company ?? companyFallback}
              </span>
              <LocationPill location={location} />
            </MetaRow>
          </div>
          {job.description ? (
            <p className="line-clamp-2 text-sm leading-relaxed text-text-secondary">
              {job.description}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-1.5">
            <BadgesRow job={job} />
            <SalaryPill salary={salary} />
          </div>
          <div className="flex items-center gap-1.5">
            <SourcePill source={source} />
            <span aria-hidden="true" className="text-text-tertiary">
              ·
            </span>
            <PostedDate iso={job.posted_date} />
          </div>
        </div>
      </Link>
      {!hideSaveAction ? (
        <div className="absolute end-3 top-3">
          <SaveAction
            saved={saved}
            onClick={handleSaveClick}
            destructive={destructiveRemove}
          />
        </div>
      ) : null}
    </Card>
  );
}

export function JobCardSkeleton({ variant = 'list' }: { variant?: JobCardVariant }) {
  if (variant === 'grid') {
    return (
      <div className="flex h-full flex-col gap-3 rounded-lg border border-border/60 bg-surface p-5">
        <div className="flex items-start gap-3">
          <div className="h-12 w-12 shrink-0 rounded-lg bg-surface-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-3/4 rounded bg-surface-muted" />
            <div className="h-3 w-1/2 rounded bg-surface-muted" />
          </div>
        </div>
        <div className="h-3 w-2/3 rounded bg-surface-muted" />
        <div className="space-y-1.5">
          <div className="h-3 w-full rounded bg-surface-muted" />
          <div className="h-3 w-5/6 rounded bg-surface-muted" />
        </div>
        <div className="mt-auto flex justify-between pt-3">
          <div className="h-3 w-1/3 rounded bg-surface-muted" />
          <div className="h-3 w-1/4 rounded bg-surface-muted" />
        </div>
      </div>
    );
  }
  if (variant === 'rail') {
    return (
      <div className="flex h-[210px] w-[280px] shrink-0 flex-col gap-2 rounded-lg border border-border/60 bg-surface p-4 sm:h-[220px] sm:w-[320px]">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 shrink-0 rounded-lg bg-surface-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-3/4 rounded bg-surface-muted" />
            <div className="h-3 w-1/2 rounded bg-surface-muted" />
          </div>
        </div>
        <div className="h-3 w-2/3 rounded bg-surface-muted" />
        <div className="mt-auto flex justify-between">
          <div className="h-3 w-1/3 rounded bg-surface-muted" />
          <div className="h-3 w-1/4 rounded bg-surface-muted" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex gap-4 rounded-lg border border-border/60 bg-surface p-5">
      <div className="h-12 w-12 shrink-0 rounded-lg bg-surface-muted" />
      <div className="flex-1 space-y-2">
        <div className="h-4 w-3/5 rounded bg-surface-muted" />
        <div className="h-3 w-1/3 rounded bg-surface-muted" />
        <div className="h-3 w-full rounded bg-surface-muted" />
        <div className="h-3 w-4/5 rounded bg-surface-muted" />
        <div className="flex justify-between pt-2">
          <div className="h-3 w-1/4 rounded bg-surface-muted" />
          <div className="h-3 w-1/5 rounded bg-surface-muted" />
        </div>
      </div>
    </div>
  );
}

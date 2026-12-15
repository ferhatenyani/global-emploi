'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  Check,
  CheckCheck,
  Mail,
  RefreshCcw,
  Settings as SettingsIcon,
} from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import type { Notification, NotificationFilters } from '@jobmarket/types';
import { notificationRepo } from '@/lib/repos';
import { useCurrentUser } from '@/lib/hooks/useCurrentUser';
import {
  Badge,
  Button,
  Card,
  CardBody,
  EmptyState,
  IconButton,
  Pagination,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
  useToast,
} from '@jobmarket/ui';
import {
  DAY_BUCKET_ORDER,
  bucketFor,
  relativeTimeInfo,
  statusMeta,
  type DayBucket,
  type RelativeTimeInfo,
  type StatusMeta,
} from './_lib/format';

const PAGE_SIZE = 20;

// 'unread' filters via unreadOnly on the DB (partial index notifications_user_
// unread_idx from 0023). The worker only writes channel='email', so the Email
// tab is a UI convenience today; it stays for when WhatsApp comes online.
type TabKey = 'all' | 'unread' | 'email';

const TAB_VALUES: TabKey[] = ['all', 'unread', 'email'];

function filtersFor(tab: TabKey, userId: string): NotificationFilters {
  const base: NotificationFilters = { userId };
  if (tab === 'unread') return { ...base, unreadOnly: true };
  if (tab === 'email') return { ...base, channel: 'email' };
  return base;
}

/** Format a RelativeTimeInfo into a locale-aware string via next-intl. */
function useRelativeTimeFormatter() {
  const t = useTranslations('account.notifications.relativeTime');
  const format = useFormatter();
  return useCallback(
    (info: RelativeTimeInfo): string => {
      switch (info.kind) {
        case 'justNow':
          return t('justNow');
        case 'oneMinute':
          return t('oneMinute');
        case 'minutes':
          return t('minutes', { count: info.count });
        case 'hours':
          return t('hours', { count: info.count });
        case 'days':
          return t('days', { count: info.count });
        case 'date':
          return format.dateTime(info.date, { day: 'numeric', month: 'short' });
      }
    },
    [t, format],
  );
}

export default function NotificationsPage() {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations('account.notifications.list');
  const tStatus = useTranslations('account.notifications.status');
  const format = useFormatter();
  const relTime = useRelativeTimeFormatter();

  // User comes from the shared SWR cache — no per-page round-trip.
  const { data: currentUser, error: userError } = useCurrentUser();
  const userId = currentUser?.id ?? null;

  const [tab, setTab] = useState<TabKey>('all');
  const [items, setItems] = useState<Notification[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Surface a session error from SWR if currentUser failed to load.
  useEffect(() => {
    if (!userError) return;
    void Promise.resolve().then(() => setError(t('loadSessionError')));
  }, [userError, t]);

  // Stable loader — numbered pagination, one page at a time. `pageOverride`
  // lets retry and page-jump reuse the same code path without racing setState.
  const load = useCallback(
    async (opts: { tab: TabKey; page: number }) => {
      if (!userId) return;
      setLoading(true);
      setError(null);
      try {
        const filters = filtersFor(opts.tab, userId);
        const result = await notificationRepo.list({
          filters,
          page: opts.page,
          pageSize: PAGE_SIZE,
        });
        // The repo already produces subject/preview from the live job (with
        // snapshot fallback for pruned jobs, post-0030). No per-row enrichment
        // needed — the earlier N+1 `jobRepo.byId` loop was 20 extra RTTs per
        // page load for information already in hand.
        setItems(result.items);
        setTotal(result.total);
        setPage(opts.page);
      } catch (e) {
        const message = e instanceof Error ? e.message : t('genericLoadError');
        setError(message);
      } finally {
        setLoading(false);
      }
    },
    [userId, t],
  );

  // Refetch on user resolution + tab change. Reset to page 1 on tab change.
  useEffect(() => {
    if (!userId) return;
    void (async () => {
      await load({ tab, page: 1 });
    })();
  }, [userId, tab, load]);

  // Group rows by day bucket. We keep insertion order (already createdAt desc)
  // within each bucket so the visible sort doesn't shuffle.
  const groups = useMemo(() => {
    const map = new Map<DayBucket, Notification[]>();
    for (const n of items) {
      const k = bucketFor(n.createdAt);
      if (!map.has(k)) map.set(k, []);
      map.get(k)!.push(n);
    }
    return DAY_BUCKET_ORDER.map((k) => ({ key: k, items: map.get(k) ?? [] }))
      .filter((g) => g.items.length > 0);
  }, [items]);

  const handleMarkRead = useCallback(
    async (id: string) => {
      // Optimistic: flip locally first, roll back on error. Idempotent server-
      // side (mark_notification_read is a no-op when read_at is already set),
      // so a duplicate call from auto-mark-on-open is safe.
      let previousReadAt: string | null | undefined;
      setItems((prev) =>
        prev.map((it) => {
          if (it.id !== id) return it;
          previousReadAt = it.readAt;
          return it.readAt ? it : { ...it, readAt: new Date().toISOString() };
        }),
      );
      try {
        await notificationRepo.markRead(id);
      } catch (e) {
        // Roll back on failure so the UI doesn't lie.
        setItems((prev) =>
          prev.map((it) => (it.id === id ? { ...it, readAt: previousReadAt ?? null } : it)),
        );
        toast.show({
          variant: 'error',
          title: t('actionImpossibleTitle'),
          description: e instanceof Error ? e.message : '',
        });
      }
    },
    [toast, t],
  );

  const handleOpen = useCallback(
    (n: Notification) => {
      // Auto mark-as-read on open: fire-and-forget alongside navigation. The
      // mark-read RPC is idempotent, so re-clicking a read row is a no-op.
      if (!n.readAt) void handleMarkRead(n.id);
      const jobId = n.jobIds[0];
      if (jobId) router.push(`/jobs/${jobId}`);
    },
    [router, handleMarkRead],
  );

  const unreadOnScreen = useMemo(() => items.some((n) => !n.readAt), [items]);

  const handleMarkAllRead = useCallback(async () => {
    if (!userId) return;
    try {
      const fn = (notificationRepo as { markAllRead?: () => Promise<void> }).markAllRead;
      if (!fn) return;
      await fn.call(notificationRepo);
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? now })));
      toast.show({
        variant: 'success',
        title: t('markAllReadToastTitle'),
      });
    } catch (e) {
      toast.show({
        variant: 'error',
        title: t('actionImpossibleTitle'),
        description: e instanceof Error ? e.message : '',
      });
    }
  }, [userId, toast, t]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
      <Header
        canMarkAllRead={unreadOnScreen}
        onMarkAllRead={handleMarkAllRead}
      />

      <div className="mt-5 sm:mt-6">
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabKey)} variant="pill">
          <TabsList className="w-full sm:w-auto">
            {TAB_VALUES.map((value) => (
              <TabsTrigger
                key={value}
                value={value}
                className="flex-1 sm:flex-none justify-center"
              >
                {t(`tabs.${value}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <section className="mt-4 sm:mt-6" aria-live="polite" aria-busy={loading}>
        {loading ? (
          <ListSkeleton />
        ) : error ? (
          <ErrorCard onRetry={() => userId && load({ tab, page })} message={error} />
        ) : items.length === 0 ? (
          <EmptyFeed tab={tab} />
        ) : (
          <>
            <ul className="overflow-hidden rounded-2xl border border-border/60 bg-surface shadow-xs">
              {groups.map((g, gi) => (
                <li key={g.key}>
                  <DayHeader label={t(`buckets.${g.key}`)} />
                  <ul>
                    {g.items.map((n, i) => {
                      const status = statusMeta(n.status, n.readAt);
                      const info = relativeTimeInfo(n.createdAt);
                      const relText = relTime(info);
                      const absText = format.dateTime(new Date(n.createdAt), {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      });
                      return (
                        <NotificationRow
                          key={n.id}
                          notification={n}
                          isLastInGroup={i === g.items.length - 1 && gi === groups.length - 1}
                          onOpen={handleOpen}
                          onMarkRead={handleMarkRead}
                          statusLabel={tStatus(status.key)}
                          statusVariant={status.variant}
                          relativeTimeText={relText}
                          absoluteTimeText={absText}
                        />
                      );
                    })}
                  </ul>
                </li>
              ))}
            </ul>

            {total > PAGE_SIZE ? (
              <div className="mt-6 border-t border-border/60 pt-6">
                <Pagination
                  page={page}
                  pageSize={PAGE_SIZE}
                  total={total}
                  onPageChange={(p) => {
                    void load({ tab, page: p });
                    const el = document.getElementById('main-content');
                    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

/* ----------------------------- header ---------------------------- */

interface HeaderProps {
  canMarkAllRead: boolean;
  onMarkAllRead: () => void;
}

function Header({ canMarkAllRead, onMarkAllRead }: HeaderProps) {
  const t = useTranslations('account.notifications.list');
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-text sm:text-[34px]">
          {t('title')}
        </h1>
        <p className="text-sm text-text-tertiary">{t('subtitle')}</p>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={onMarkAllRead}
        disabled={!canMarkAllRead}
        leftIcon={<CheckCheck aria-hidden="true" className="h-4 w-4" />}
      >
        {t('markAllRead')}
      </Button>
    </div>
  );
}

/* ----------------------------- day header ---------------------------- */

function DayHeader({ label }: { label: string }) {
  return (
    <div
      role="presentation"
      className="sticky top-0 z-10 flex items-center gap-2 border-b border-border/40 bg-surface/85 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-text-tertiary backdrop-blur supports-[backdrop-filter]:bg-surface/70 sm:px-5"
    >
      <span>{label}</span>
    </div>
  );
}

/* ----------------------------- row ---------------------------- */

interface RowProps {
  notification: Notification;
  isLastInGroup: boolean;
  onOpen: (n: Notification) => void;
  onMarkRead: (id: string) => void;
  statusLabel: string;
  statusVariant: StatusMeta['variant'];
  relativeTimeText: string;
  absoluteTimeText: string;
}

function NotificationRow({
  notification,
  onOpen,
  onMarkRead,
  statusLabel,
  statusVariant,
  relativeTimeText,
  absoluteTimeText,
}: RowProps) {
  const t = useTranslations('account.notifications.list');
  const isUnread = !notification.readAt;
  const headline = notification.subject;

  const rowAria = t('rowAriaLabel', {
    headline,
    status: statusLabel,
    time: relativeTimeText,
  });

  return (
    <li className="relative">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(notification)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(notification);
          }
        }}
        className={cn(
          'flex w-full items-start gap-3 px-4 py-3.5 text-start sm:gap-4 sm:px-5 sm:py-4',
          'border-t border-border/40 first:border-t-0 cursor-pointer',
          'transition-colors duration-fast ease-standard',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/40',
          isUnread
            ? 'bg-primary-50/40 hover:bg-primary-50/70 active:bg-primary-50 dark:bg-primary-500/[0.04] dark:hover:bg-primary-500/[0.08]'
            : 'hover:bg-surface-muted/70 active:bg-surface-muted',
        )}
        aria-label={rowAria}
      >
        {/* Channel glyph — only email exists in this backend. Filled tint when
            unread, subtle when read. */}
        <span
          aria-hidden="true"
          className={cn(
            'mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
            isUnread
              ? 'bg-primary-500 text-white shadow-xs'
              : 'bg-primary-50 text-primary-600 dark:bg-primary-500/10 dark:text-primary-300',
          )}
        >
          <Mail className="h-[18px] w-[18px]" strokeWidth={2} />
        </span>

        {/* Body */}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2 sm:gap-3">
            <p
              className={cn(
                'min-w-0 text-[15px] leading-snug tracking-[-0.005em] text-text',
                isUnread ? 'font-semibold' : 'font-medium',
              )}
            >
              <span className="line-clamp-2">{headline}</span>
            </p>
            {/* Top-right cluster: time + mark-read button live in the same flex
                row so they can't overlap. Button is a native <button>, not
                nested inside another button (the row itself is a div now). */}
            <div className="flex shrink-0 items-center gap-1 pt-0.5">
              <time
                dateTime={notification.createdAt}
                title={absoluteTimeText}
                className={cn(
                  'whitespace-nowrap text-xs tabular-nums',
                  isUnread ? 'font-medium text-primary-600 dark:text-primary-400' : 'text-text-tertiary',
                )}
              >
                {relativeTimeText}
              </time>
              {isUnread ? (
                <IconButton
                  aria-label={t('markReadAriaLabel')}
                  variant="ghost"
                  size="sm"
                  className="-me-1 h-7 w-7 min-h-0 min-w-0 [&_svg]:h-3.5 [&_svg]:w-3.5"
                  onClick={(e) => {
                    e.stopPropagation();
                    onMarkRead(notification.id);
                  }}
                >
                  <Check />
                </IconButton>
              ) : null}
            </div>
          </div>

          <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-text-secondary">
            {notification.preview
              ? t('matchesProfileWithPreview', { preview: notification.preview })
              : t('matchesProfile')}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge
              size="sm"
              variant={statusVariant === 'neutral' ? 'default' : statusVariant}
              dot
            >
              {statusLabel}
            </Badge>
            <span className="text-xs text-text-tertiary">{t('channelEmail')}</span>
          </div>
        </div>
      </div>
    </li>
  );
}

/* ----------------------------- skeleton ---------------------------- */

function ListSkeleton() {
  return (
    <ul className="overflow-hidden rounded-2xl border border-border/60 bg-surface">
      <li className="border-b border-border/40 bg-surface/80 px-4 py-2.5 sm:px-5">
        <Skeleton width={92} height={11} />
      </li>
      {Array.from({ length: 6 }).map((_, i) => (
        <li key={i} className="flex items-start gap-3 px-4 py-4 sm:gap-4 sm:px-5">
          <Skeleton variant="circle" width={36} height={36} />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Skeleton height={14} width={`${60 + (i % 3) * 10}%`} />
              <Skeleton height={11} width={48} />
            </div>
            <Skeleton height={11} width="85%" />
            <div className="flex items-center gap-2">
              <Skeleton height={16} width={62} className="rounded-full" />
              <Skeleton height={11} width={56} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ----------------------------- error / empty ---------------------------- */

function ErrorCard({ message, onRetry }: { message: string; onRetry: () => void }) {
  const t = useTranslations('account.notifications.list');
  return (
    <Card variant="outline" padding="lg" className="border-error-100/80 bg-error-50/40 dark:bg-error-500/[0.04]">
      <CardBody className="flex flex-col items-start gap-3 text-text">
        <div className="flex items-center gap-2 text-error-600">
          <AlertCircle aria-hidden="true" className="h-5 w-5" />
          <h2 className="text-base font-semibold tracking-tight">{t('errorTitle')}</h2>
        </div>
        <p className="text-sm text-text-secondary">{message}</p>
        <Button
          variant="secondary"
          size="sm"
          onClick={onRetry}
          leftIcon={<RefreshCcw aria-hidden="true" className="h-4 w-4" />}
        >
          {t('retry')}
        </Button>
      </CardBody>
    </Card>
  );
}

function EmptyFeed({ tab }: { tab: TabKey }) {
  const t = useTranslations('account.notifications.list');
  const isFiltered = tab !== 'all';
  return (
    <EmptyState
      icon={<BellRing aria-hidden="true" />}
      title={isFiltered ? t('emptyFilteredTitle') : t('emptyTitle')}
      description={isFiltered ? t('emptyFilteredDescription') : t('emptyDescription')}
      action={
        isFiltered ? (
          <Link href="/notifications" className="inline-flex">
            <Button variant="secondary" size="sm">{t('viewAll')}</Button>
          </Link>
        ) : (
          <Link href="/settings/notifications" className="inline-flex">
            <Button
              variant="primary"
              size="sm"
              leftIcon={<SettingsIcon aria-hidden="true" className="h-4 w-4" />}
            >
              {t('configure')}
            </Button>
          </Link>
        )
      }
    />
  );
}

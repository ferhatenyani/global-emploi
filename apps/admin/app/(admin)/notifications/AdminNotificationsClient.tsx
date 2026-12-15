'use client';

import {
  AlertCircle,
  AlertTriangle,
  ClipboardCopy,
  Clock,
  Copy,
  Eye,
  Inbox,
  Mail,
  MessageCircle,
  MoreHorizontal,
  Send,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Drawer,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  EmptyState,
  IconButton,
  Pagination,
  SearchInput,
  Select,
  Skeleton,
  Table,
  type TableColumn,
  useToast,
} from '@jobmarket/ui';
import type {
  JobView,
  Notification,
  NotificationChannel,
  NotificationStatus,
  Pagination as PaginationT,
  User,
} from '@jobmarket/types';
import { jobRepo, notificationRepo, userRepo } from '@/lib/repos';
import type { AdminNotificationRepo, AdminNotificationStats } from '@/lib/repos/notificationRepo.real';

// The mock notificationRepo doesn't expose stats(); when the admin mock is
// wired via NEXT_PUBLIC_USE_MOCK_NOTIFICATIONS the call falls back to a
// zeroed shape (same treatment as the dashboard in app/(admin)/page.tsx).
const adminNotifs = notificationRepo as unknown as AdminNotificationRepo;
const ZERO_STATS: AdminNotificationStats = {
  byStatus: { queued: 0, sent: 0, failed: 0, read: 0 },
  byChannel: { email: 0, whatsapp: 0 },
  sent24h: 0,
  failed24h: 0,
  read24h: 0,
  total: 0,
  deliveryRate: 100,
};
import { AdminPageShell, FilterBar, PageHeader } from '../../_lib/admin-shell';
import { formatDateTime, formatNumber, relativeFromNow, truncate } from '../../_lib/format';

const PAGE_SIZE = 25;

type ChannelFilter = 'all' | NotificationChannel;
type StatusFilter = 'all' | NotificationStatus;
type DateFilter = '24h' | '7d' | '30d' | 'all';

const STATUS_LABELS: Record<NotificationStatus, string> = {
  sent: 'Envoyée',
  read: 'Lue',
  failed: 'Échec',
  queued: 'En file',
};

const STATUS_VARIANTS: Record<NotificationStatus, 'success' | 'info' | 'error' | 'warning'> = {
  sent: 'success',
  read: 'info',
  failed: 'error',
  queued: 'warning',
};

const CHANNEL_LABELS: Record<NotificationChannel, string> = {
  email: 'Email',
  whatsapp: 'WhatsApp',
};


export function AdminNotificationsClient() {
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [channel, setChannel] = useState<ChannelFilter>('all');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [dateRange, setDateRange] = useState<DateFilter>('30d');
  const [userId, setUserId] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<PaginationT<Notification> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<Map<string, User>>(new Map());

  const [drawerNotification, setDrawerNotification] = useState<Notification | null>(null);
  const [drawerUser, setDrawerUser] = useState<User | null>(null);
  const [drawerJobs, setDrawerJobs] = useState<JobView[]>([]);

  // Stats now come from the aggregate RPC (0036) instead of pulling 500 rows to
  // count in JS. Users list stays a bulk pull because the drawer + recipient
  // column need to resolve names/emails; 200 is a soft cap for now.
  const [stats, setStats] = useState<AdminNotificationStats>(ZERO_STATS);
  useEffect(() => {
    let cancelled = false;
    if (typeof adminNotifs.stats === 'function') {
      adminNotifs
        .stats()
        .then((s) => {
          if (!cancelled) setStats(s);
        })
        .catch(() => {
          /* non-fatal */
        });
    }
    userRepo
      .list({ pageSize: 200, page: 1 })
      .then((res) => {
        if (cancelled) return;
        const map = new Map<string, User>();
        for (const u of res.items) map.set(u.id, u);
        setUsers(map);
      })
      .catch(() => {
        /* non-fatal */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);

      // Date range is a server-side filter now (createdSince). Applying it
      // client-side to a paginated page silently under-counted the filtered
      // total and misled every page-jump.
      const cutoff = dateCutoff(dateRange);
      const createdSince = cutoff !== null ? new Date(cutoff).toISOString() : undefined;

      try {
        const res = await notificationRepo.list({
          filters: {
            query: query.trim() || undefined,
            channel: channel === 'all' ? undefined : channel,
            status: status === 'all' ? undefined : status,
            userId: userId === 'all' ? undefined : userId,
            createdSince,
          },
          page,
          pageSize: PAGE_SIZE,
        });
        if (cancelled) return;
        setData(res);
        setLoading(false);
      } catch (e: unknown) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Erreur de chargement');
        setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [query, channel, status, dateRange, userId, page]);

  const rows = data?.items ?? [];
  const total = data?.total ?? 0;

  const userOptions = useMemo(
    () => [
      { value: 'all', label: 'Utilisateur · tous' },
      ...Array.from(users.values())
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .slice(0, 100)
        .map((u) => ({ value: u.id, label: `${u.fullName} · ${u.email}` })),
    ],
    [users],
  );

  function clearAll() {
    setQuery('');
    setChannel('all');
    setStatus('all');
    setDateRange('30d');
    setUserId('all');
    setPage(1);
  }

  async function openDrawer(notif: Notification) {
    setDrawerNotification(notif);
    const u = users.get(notif.userId) ?? (await userRepo.byId(notif.userId));
    setDrawerUser(u ?? null);
    const jobs = await Promise.all(notif.jobIds.map((id) => jobRepo.byId(id)));
    setDrawerJobs(jobs.filter((j): j is JobView => j !== null));
  }

  function closeDrawer() {
    setDrawerNotification(null);
    setDrawerUser(null);
    setDrawerJobs([]);
  }

  function copyId(id: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(id);
      toast.show({ title: 'Identifiant copié', variant: 'success' });
    }
  }

  // Columns ------------------------------------------------------------
  const columns: TableColumn<Notification>[] = [
    {
      id: 'recipient',
      header: 'Destinataire',
      cell: (row) => {
        const u = users.get(row.userId);
        return (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar size="sm" name={u?.fullName} src={u?.avatarUrl} />
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-text">{u?.fullName ?? row.userId}</div>
              <div className="truncate text-xs text-text-tertiary">
                {row.channel === 'whatsapp' ? u?.profile.phoneE164 ?? u?.email : u?.email}
              </div>
            </div>
          </div>
        );
      },
      className: 'min-w-[220px]',
    },
    {
      id: 'channel',
      header: 'Canal',
      cell: (row) => <ChannelTag channel={row.channel} />,
      hideBelow: 'sm',
    },
    {
      id: 'subject',
      header: 'Sujet',
      cell: (row) => (
        <div className="min-w-0">
          <div className="truncate text-sm text-text">{row.subject}</div>
          <div className="truncate text-xs text-text-tertiary">{truncate(row.preview, 70)}</div>
        </div>
      ),
      className: 'min-w-[220px]',
      hideBelow: 'md',
    },
    {
      id: 'status',
      header: 'Statut',
      cell: (row) => (
        <Badge variant={STATUS_VARIANTS[row.status]} size="sm" dot>
          {STATUS_LABELS[row.status]}
        </Badge>
      ),
    },
    {
      id: 'sentAt',
      header: 'Envoyé',
      sortable: false,
      cell: (row) => (
        <div className="whitespace-nowrap">
          <div className="text-sm tabular-nums text-text">{relativeFromNow(row.sentAt ?? row.createdAt)}</div>
          <div className="text-xs text-text-tertiary tabular-nums">
            {formatDateTime(row.sentAt ?? row.createdAt)}
          </div>
        </div>
      ),
      hideBelow: 'sm',
    },
    {
      id: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'end',
      cell: (row) => (
        <span onClick={(e) => e.stopPropagation()}>
          <DropdownMenu
            align="end"
            trigger={
              <IconButton aria-label={`Actions pour la notification ${row.id}`} size="sm" variant="ghost">
                <MoreHorizontal />
              </IconButton>
            }
          >
            <DropdownMenuItem leftIcon={<Eye />} onSelect={() => openDrawer(row)}>
              Voir le payload
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem leftIcon={<Copy />} onSelect={() => copyId(row.id)}>
              Copier l&apos;identifiant
            </DropdownMenuItem>
          </DropdownMenu>
        </span>
      ),
      className: 'w-12',
    },
  ];

  const activeFiltersCount =
    (query ? 1 : 0) +
    (channel !== 'all' ? 1 : 0) +
    (status !== 'all' ? 1 : 0) +
    (dateRange !== '30d' ? 1 : 0) +
    (userId !== 'all' ? 1 : 0);

  return (
    <AdminPageShell>
      <PageHeader
        eyebrow="Communication"
        title="Notifications envoyées"
        description="Historique complet des notifications email et WhatsApp envoyées aux candidats."
      />

      {/* Stats strip — sourced from the aggregate notification_stats() RPC. */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile
          icon={<Send className="h-4 w-4" />}
          label="Envoyées 24 h"
          value={formatNumber(stats?.sent24h ?? 0)}
          accent="primary"
        />
        <StatTile
          icon={<Sparkles className="h-4 w-4" />}
          label="Taux de livraison"
          value={`${(stats?.deliveryRate ?? 100).toFixed(1)} %`}
          accent={
            (stats?.deliveryRate ?? 100) >= 95
              ? 'success'
              : (stats?.deliveryRate ?? 100) >= 85
                ? 'warning'
                : 'error'
          }
        />
        <StatTile
          icon={<XCircle className="h-4 w-4" />}
          label="Échecs 24 h"
          value={formatNumber(stats?.failed24h ?? 0)}
          accent={
            (stats?.failed24h ?? 0) > 5
              ? 'error'
              : (stats?.failed24h ?? 0) > 0
                ? 'warning'
                : 'neutral'
          }
        />
        <StatTile
          icon={<Eye className="h-4 w-4" />}
          label="Lues 24 h"
          value={formatNumber(stats?.read24h ?? 0)}
          accent="success"
        />
      </div>

      {/* Filter strip */}
      <FilterBar>
        <div className="w-full min-w-0 sm:max-w-sm">
          <SearchInput
            size="sm"
            placeholder="Rechercher destinataire, sujet…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            onClear={() => {
              setQuery('');
              setPage(1);
            }}
          />
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <Select
            size="sm"
            aria-label="Canal"
            className="w-[140px]"
            value={channel}
            onChange={(e) => {
              setChannel(e.target.value as ChannelFilter);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'Canal · tous' },
              { value: 'email', label: 'Email' },
              { value: 'whatsapp', label: 'WhatsApp' },
            ]}
          />
          <Select
            size="sm"
            aria-label="Statut"
            className="w-[150px]"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as StatusFilter);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'Statut · tous' },
              { value: 'sent', label: 'Envoyée' },
              { value: 'read', label: 'Lue' },
              { value: 'failed', label: 'Échec' },
              { value: 'queued', label: 'En file' },
            ]}
          />
          <Select
            size="sm"
            aria-label="Période"
            className="w-[160px]"
            value={dateRange}
            onChange={(e) => {
              setDateRange(e.target.value as DateFilter);
              setPage(1);
            }}
            options={[
              { value: '24h', label: 'Dernières 24 h' },
              { value: '7d', label: 'Derniers 7 jours' },
              { value: '30d', label: 'Derniers 30 jours' },
              { value: 'all', label: 'Toutes les dates' },
            ]}
          />
          <Select
            size="sm"
            aria-label="Utilisateur"
            className="w-[220px]"
            value={userId}
            onChange={(e) => {
              setUserId(e.target.value);
              setPage(1);
            }}
            options={userOptions}
          />
          {activeFiltersCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={clearAll}>
              Effacer ({activeFiltersCount})
            </Button>
          ) : null}
        </div>
      </FilterBar>

      {/* Table */}
      {error ? (
        <Card variant="outline" padding="lg">
          <div className="flex items-center gap-3">
            <AlertCircle className="h-5 w-5 text-error-500" aria-hidden="true" />
            <p className="text-sm text-text-secondary">{error}</p>
          </div>
        </Card>
      ) : loading && !data ? (
        <NotificationsSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<Inbox />}
          title="Aucune notification ne correspond"
          description="Modifiez les filtres ou élargissez la période pour afficher plus de résultats."
          action={
            <Button variant="secondary" size="sm" onClick={clearAll}>
              Effacer les filtres
            </Button>
          }
        />
      ) : (
        <Card variant="elevated" padding="none" className="overflow-hidden">
          <Table
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={(r) => openDrawer(r)}
            mobileCardRender={(row) => {
              const u = users.get(row.userId);
              return (
                <article className="flex flex-col gap-2">
                  <header className="flex items-start gap-3">
                    <Avatar size="sm" name={u?.fullName} src={u?.avatarUrl} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-text">{u?.fullName ?? row.userId}</div>
                      <div className="truncate text-xs text-text-tertiary">
                        {row.channel === 'whatsapp' ? u?.profile.phoneE164 ?? u?.email : u?.email}
                      </div>
                    </div>
                    <Badge variant={STATUS_VARIANTS[row.status]} size="sm" dot className="shrink-0">
                      {STATUS_LABELS[row.status]}
                    </Badge>
                  </header>
                  <div className="text-sm text-text">{row.subject}</div>
                  <div className="line-clamp-2 text-xs text-text-tertiary">{row.preview}</div>
                  <footer className="flex items-center justify-between text-xs text-text-tertiary tabular-nums">
                    <ChannelTag channel={row.channel} compact />
                    <span>{relativeFromNow(row.sentAt ?? row.createdAt)}</span>
                  </footer>
                </article>
              );
            }}
          />
          <div className="border-t border-border bg-surface px-4 py-3">
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
          </div>
        </Card>
      )}

      {/* Drawer */}
      <NotificationDrawer
        notification={drawerNotification}
        user={drawerUser}
        jobs={drawerJobs}
        onClose={closeDrawer}
      />
    </AdminPageShell>
  );
}

// ----------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------

function dateCutoff(range: DateFilter): number | null {
  const now = Date.now();
  switch (range) {
    case '24h':
      return now - 24 * 3600 * 1000;
    case '7d':
      return now - 7 * 24 * 3600 * 1000;
    case '30d':
      return now - 30 * 24 * 3600 * 1000;
    case 'all':
    default:
      return null;
  }
}

function ChannelTag({ channel, compact }: { channel: NotificationChannel; compact?: boolean }) {
  const icon = channel === 'email' ? <Mail className="h-3.5 w-3.5" aria-hidden="true" /> : <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium ${
        channel === 'email'
          ? 'border-info-100 bg-info-50 text-info-700 dark:border-info-500/20 dark:bg-info-500/10 dark:text-info-300'
          : 'border-success-100 bg-success-50 text-success-700 dark:border-success-500/20 dark:bg-success-500/10 dark:text-success-300'
      }`}
    >
      {icon}
      {compact ? null : CHANNEL_LABELS[channel]}
    </span>
  );
}

type StatAccent = 'primary' | 'success' | 'warning' | 'error' | 'neutral';

const STAT_TILE_CLASSES: Record<StatAccent, string> = {
  primary: 'bg-primary-500/10 text-primary-600 dark:text-primary-400',
  success: 'bg-success-500/10 text-success-600 dark:text-success-400',
  warning: 'bg-warning-500/10 text-warning-600 dark:text-warning-400',
  error: 'bg-error-500/10 text-error-600 dark:text-error-400',
  neutral: 'bg-surface-muted text-text-secondary',
};

function StatTile({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  accent: StatAccent;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-surface p-3 shadow-xs">
      <span className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${STAT_TILE_CLASSES[accent]}`}>{icon}</span>
      <div className="min-w-0">
        <div className="truncate text-xs font-medium uppercase tracking-wide text-text-tertiary">{label}</div>
        <div className="text-lg font-semibold tabular-nums text-text">{value}</div>
      </div>
    </div>
  );
}

function NotificationsSkeleton() {
  return (
    <Card variant="elevated" padding="none" className="overflow-hidden">
      <div className="hidden md:block">
        <div className="border-b border-border bg-surface-muted px-4 py-3">
          <Skeleton variant="text" width="30%" />
        </div>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-border px-4 py-3 last:border-b-0">
            <Skeleton variant="circle" width={32} height={32} />
            <div className="flex-1 space-y-1.5">
              <Skeleton variant="text" width="40%" />
              <Skeleton variant="text" width="60%" />
            </div>
            <Skeleton variant="rect" width={72} height={20} />
            <Skeleton variant="rect" width={80} height={16} />
            <Skeleton variant="circle" width={28} height={28} />
          </div>
        ))}
      </div>
      <div className="space-y-3 p-3 md:hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-border p-3">
            <div className="flex items-center gap-3">
              <Skeleton variant="circle" width={32} height={32} />
              <div className="flex-1 space-y-1.5">
                <Skeleton variant="text" width="60%" />
                <Skeleton variant="text" width="80%" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

// ----------------------------------------------------------------------
// Drawer
// ----------------------------------------------------------------------

function NotificationDrawer({
  notification,
  user,
  jobs,
  onClose,
}: {
  notification: Notification | null;
  user: User | null;
  jobs: JobView[];
  onClose: () => void;
}) {
  const toast = useToast();
  if (!notification) return null;

  // Timeline derived strictly from row timestamps. The worker writes created
  // → sent (or failed); read_at flips when the recipient opens the message.
  const timeline: { ts: string; label: string; icon: React.ReactNode; tone: 'default' | 'success' | 'error' | 'warning' }[] = [
    { ts: notification.createdAt, label: 'Notification créée', icon: <Sparkles className="h-3.5 w-3.5" />, tone: 'default' },
  ];
  if (notification.sentAt) {
    timeline.push({
      ts: notification.sentAt,
      label: notification.channel === 'email' ? 'Envoyée par email' : 'Envoyée par WhatsApp',
      icon: <Send className="h-3.5 w-3.5" />,
      tone: 'success',
    });
  }
  if (notification.status === 'failed' && notification.errorMessage) {
    timeline.push({
      ts: notification.sentAt ?? notification.createdAt,
      label: `Échec : ${notification.errorMessage}`,
      icon: <AlertTriangle className="h-3.5 w-3.5" />,
      tone: 'error',
    });
  }
  if (notification.readAt) {
    timeline.push({
      ts: notification.readAt,
      label: 'Lue par le destinataire',
      icon: <Eye className="h-3.5 w-3.5" />,
      tone: 'success',
    });
  }
  if (notification.status === 'queued') {
    timeline.push({
      ts: notification.createdAt,
      label: 'En attente de livraison',
      icon: <Clock className="h-3.5 w-3.5" />,
      tone: 'warning',
    });
  }

  const payload = {
    id: notification.id,
    userId: notification.userId,
    channel: notification.channel,
    kind: notification.kind,
    subject: notification.subject,
    preview: notification.preview,
    jobIds: notification.jobIds,
    metadata: {
      createdAt: notification.createdAt,
      sentAt: notification.sentAt,
      readAt: notification.readAt,
      status: notification.status,
      errorMessage: notification.errorMessage,
    },
  };

  const payloadStr = JSON.stringify(payload, null, 2);

  return (
    <Drawer
      open
      onClose={onClose}
      side="right"
      size="full"
      title={notification.subject}
      description={`Notification ${notification.id}`}
      footer={
        <Button variant="ghost" size="md" onClick={onClose}>
          Fermer
        </Button>
      }
    >
      <div className="space-y-5 pb-4">
        {/* Status & channel strip */}
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={STATUS_VARIANTS[notification.status]} size="md" dot>
            {STATUS_LABELS[notification.status]}
          </Badge>
          <ChannelTag channel={notification.channel} />
          <Badge size="sm" variant="default">
            {notification.kind === 'job_match' ? 'Job match' : notification.kind === 'digest' ? 'Digest' : 'Système'}
          </Badge>
        </div>

        {/* Recipient */}
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Destinataire</h3>
          <div className="flex items-center gap-3 rounded-lg border border-border bg-surface p-3">
            <Avatar size="md" name={user?.fullName} src={user?.avatarUrl} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-text">{user?.fullName ?? notification.userId}</div>
              <div className="truncate text-xs text-text-tertiary">
                {notification.channel === 'whatsapp' ? user?.profile.phoneE164 ?? user?.email : user?.email}
              </div>
            </div>
            {user ? (
              <Badge variant="default" size="sm">
                {user.locale.toUpperCase()}
              </Badge>
            ) : null}
          </div>
        </section>

        {/* Preview */}
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Contenu</h3>
          <div className="rounded-lg border border-border bg-surface p-3">
            <p className="text-sm font-medium text-text">{notification.subject}</p>
            <p className="mt-1 text-sm text-text-secondary">{notification.preview}</p>
          </div>
        </section>

        {/* Delivery timeline */}
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Journal de livraison</h3>
          <ol className="space-y-2">
            {timeline.map((t, i) => (
              <li key={i} className="relative flex items-start gap-3 rounded-lg border border-border bg-surface p-3">
                <span
                  className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                    t.tone === 'success'
                      ? 'bg-success-500/10 text-success-600 dark:text-success-400'
                      : t.tone === 'error'
                        ? 'bg-error-500/10 text-error-600 dark:text-error-400'
                        : t.tone === 'warning'
                          ? 'bg-warning-500/10 text-warning-600 dark:text-warning-400'
                          : 'bg-primary-500/10 text-primary-600 dark:text-primary-400'
                  }`}
                >
                  {t.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-text">{t.label}</p>
                  <p className="mt-0.5 text-xs text-text-tertiary tabular-nums">
                    {formatDateTime(t.ts)} · {relativeFromNow(t.ts)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Associated jobs */}
        {jobs.length > 0 ? (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">
              Offres associées · {jobs.length}
            </h3>
            <ul className="divide-y divide-border rounded-lg border border-border">
              {jobs.map((j) => (
                <li key={j.id} className="flex items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text">{j.title}</p>
                    <p className="truncate text-xs text-text-tertiary">{j.company ?? '—'}</p>
                  </div>
                  <Badge size="sm" variant={j.status === 'active' ? 'success' : 'neutral'} dot>
                    {j.status === 'active' ? 'Active' : 'Expirée'}
                  </Badge>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Raw payload */}
        <section>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-text-tertiary">Payload brut</h3>
            <IconButton
              aria-label="Copier le payload"
              size="sm"
              variant="ghost"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  void navigator.clipboard.writeText(payloadStr);
                  toast.show({ variant: 'success', title: 'Payload copié' });
                }
              }}
            >
              <ClipboardCopy />
            </IconButton>
          </div>
          <pre className="max-h-[40vh] overflow-auto rounded-lg border border-border bg-bg p-3 text-xs leading-relaxed text-text-secondary tabular-nums">
            <code>{payloadStr}</code>
          </pre>
        </section>
      </div>
    </Drawer>
  );
}

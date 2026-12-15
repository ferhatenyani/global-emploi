'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Briefcase,
  CheckCircle2,
  Database,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  IconButton,
  KPICard,
  Skeleton,
} from '@jobmarket/ui';
import { activityRepo, jobRepo, sourceRepo } from '@/lib/repos';
import { notificationRepo } from '@/lib/repos';
import { adminAuthRepo } from '@/lib/auth';
import { createClient } from '@/lib/supabase/client';
import type {
  ActivityEntry,
  ActivityKind,
  AdminUser,
  SourceHealth,
} from '@jobmarket/types';
import type { AdminNotificationStats } from '@/lib/repos/notificationRepo.real';
import { HBarChart, LineChart } from '../_lib/charts';

interface DashboardData {
  admin: AdminUser;
  jobsTotal: number;
  usersTotal: number;
  notifStats: AdminNotificationStats;
  sources: SourceHealth[];
  jobsBySource: Array<{ label: string; value: number }>;
  ingest30: { date: string; value: number }[];
  activity: ActivityEntry[];
}

const SOURCE_LIST_LIMIT = 9;

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function load() {
    try {
      setError(null);
      const supabase = createClient();
      const [
        admin,
        jobsPage,
        usersCount,
        notifStats,
        sources,
        activityPage,
        ingest30,
      ] = await Promise.all([
        adminAuthRepo.currentAdmin(),
        jobRepo.list({ page: 1, pageSize: 1 }),
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        // stats() lives on the real repo only. If the mock is wired in via
        // NEXT_PUBLIC_USE_MOCK_NOTIFICATIONS, fall back to a zeroed shape.
        ('stats' in notificationRepo
          ? (notificationRepo as unknown as { stats: () => Promise<AdminNotificationStats> }).stats()
          : Promise.resolve<AdminNotificationStats>({
              byStatus: { queued: 0, sent: 0, failed: 0, read: 0 },
              byChannel: { email: 0, whatsapp: 0 },
              sent24h: 0,
              failed24h: 0,
              read24h: 0,
              total: 0,
              deliveryRate: 100,
            })),
        sourceRepo.list(),
        activityRepo.list({ page: 1, pageSize: 8 }),
        sourceRepo.dailyIngestion?.(30) ?? Promise.resolve([]),
      ]);
      if (!admin) throw new Error('Session expirée');

      const jobsBySource = sources
        .map((s) => ({ label: s.label, value: s.jobsActive }))
        .sort((a, b) => b.value - a.value);

      const dashboardData: DashboardData = {
        admin,
        jobsTotal: jobsPage.total,
        usersTotal: usersCount.count ?? 0,
        notifStats,
        sources,
        jobsBySource,
        ingest30,
        activity: activityPage.items,
      };
      setData(dashboardData);
    } catch (e) {
      setError((e as Error).message || 'Erreur inconnue');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void (async () => {
      await load();
    })();
  }, []);

  function handleRefresh() {
    setRefreshing(true);
    load();
  }

  const today = formatTodayFr(new Date());
  const activeSourcesWithJobs = data
    ? data.sources.filter((s) => s.jobsActive > 0).length
    : 0;
  const degradedSourcesCount = data ? degradedCount(data.sources) : 0;

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-5 sm:px-6 sm:py-7 lg:px-8 lg:py-8">
      <header className="mb-6 flex flex-col gap-4 sm:mb-7 md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wider text-text-tertiary">
            {today}
          </p>
          <h1 className="mt-1 text-balance text-2xl font-semibold tracking-tight text-text sm:text-[28px]">
            {loading || !data ? (
              <Skeleton width={260} height={28} />
            ) : (
              <>
                Bonjour, <span className="text-text">{firstName(data.admin.fullName)}</span>
              </>
            )}
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            Vue d&apos;ensemble de l&apos;écosystème GlobalEmploi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <IconButton
            aria-label="Actualiser les données"
            variant="secondary"
            size="sm"
            loading={refreshing}
            onClick={handleRefresh}
          >
            <RefreshCw className={refreshing ? 'animate-spin' : ''} />
          </IconButton>
        </div>
      </header>

      {error ? <ErrorBanner message={error} onRetry={handleRefresh} /> : null}

      <section className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-4">
        {loading || !data ? (
          Array.from({ length: 4 }).map((_, i) => <KPISkeleton key={i} />)
        ) : (
          <>
            {/* KPI icon tones cycle to make the row read at a glance:
                jobs = primary (the product), users = secondary (positive
                growth), notifications = primary again, degraded = accent
                amber (attention). Values themselves stay neutral. */}
            <KPICard
              label="Offres totales"
              value={data.jobsTotal.toLocaleString('fr-FR')}
              icon={<Briefcase />}
              tone="primary"
              delta={null}
              footnote={`actives · ${activeSourcesWithJobs} source${activeSourcesWithJobs > 1 ? 's' : ''}`}
            />
            <KPICard
              label="Utilisateurs"
              value={data.usersTotal.toLocaleString('fr-FR')}
              icon={<Users />}
              tone="secondary"
              delta={null}
              footnote="profils enregistrés"
            />
            <KPICard
              label="Notifications envoyées"
              value={data.notifStats.byStatus.sent.toLocaleString('fr-FR')}
              icon={<Bell />}
              tone="primary"
              delta={null}
              footnote={`${data.notifStats.byStatus.failed.toLocaleString('fr-FR')} échec${data.notifStats.byStatus.failed > 1 ? 's' : ''} · ${data.notifStats.sent24h.toLocaleString('fr-FR')} sur 24 h`}
            />
            <KPICard
              label="Sources dégradées"
              value={`${degradedSourcesCount}/${data.sources.length}`}
              icon={<Database />}
              tone="accent"
              delta={null}
              footnote={
                degradedSourcesCount > 0
                  ? `dernier run il y a ${minutesAgoLabel(data.sources)}`
                  : `tous systèmes nominaux · il y a ${minutesAgoLabel(data.sources)}`
              }
            />
          </>
        )}
      </section>

      <section className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card variant="elevated" padding="lg">
            <CardHeader>
              <div className="flex min-w-0 flex-col gap-0.5">
                <CardTitle>Offres ingérées</CardTitle>
                <p className="text-xs text-text-tertiary">30 derniers jours · cumul quotidien</p>
              </div>
            </CardHeader>
            <CardBody className="!text-text">
              {loading || !data ? (
                <Skeleton height={240} className="w-full rounded-lg" />
              ) : data.ingest30.length === 0 ? (
                <p className="py-10 text-center text-sm text-text-tertiary">
                  Pas de données d&apos;ingestion sur les 30 derniers jours.
                </p>
              ) : (
                <LineChart data={data.ingest30} ariaLabel="Offres ingérées par jour sur les 30 derniers jours" />
              )}
            </CardBody>
          </Card>

          <Card variant="elevated" padding="lg">
            <CardHeader>
              <div className="flex min-w-0 flex-col gap-0.5">
                <CardTitle>Répartition par source</CardTitle>
                <p className="text-xs text-text-tertiary">Offres actives par connecteur</p>
              </div>
              <Link
                href="/sources"
                className="inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
              >
                Toutes les sources
                <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <CardBody className="!text-text">
              {loading || !data ? (
                <div className="flex flex-col gap-2.5">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} height={20} className="w-full" />
                  ))}
                </div>
              ) : (
                <HBarChart data={data.jobsBySource} ariaLabel="Répartition des offres actives par source" />
              )}
            </CardBody>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card variant="elevated" padding="lg">
            <CardHeader>
              <div className="flex min-w-0 flex-col gap-0.5">
                <CardTitle>État des sources</CardTitle>
                <p className="text-xs text-text-tertiary">9 connecteurs surveillés</p>
              </div>
            </CardHeader>
            <CardBody className="!text-text">
              {loading || !data ? (
                <div className="flex flex-col gap-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} height={42} className="w-full" />
                  ))}
                </div>
              ) : (
                <ul className="-mx-1 flex flex-col">
                  {data.sources.slice(0, SOURCE_LIST_LIMIT).map((s) => (
                    <li key={s.name}>
                      <Link
                        href="/sources"
                        className="group flex items-center gap-3 rounded-md px-1.5 py-2 transition-colors hover:bg-surface-muted"
                      >
                        <span aria-hidden="true" className="inline-flex h-2 w-2 shrink-0 rounded-full" style={{ background: statusColor(s.status) }} />
                        <span className="flex min-w-0 flex-1 flex-col leading-tight">
                          <span className="truncate text-sm font-medium text-text">{s.label}</span>
                          <span className="truncate text-[11px] text-text-tertiary">
                            {statusLabel(s.status)} · {timeAgoFr(s.lastRunAt)}
                          </span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className="block text-sm font-medium tabular-nums text-text">
                            {s.jobsActive.toLocaleString('fr-FR')}
                          </span>
                          <span className="block text-[10px] uppercase tracking-wider text-text-tertiary">
                            offres
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card variant="elevated" padding="lg">
            <CardHeader>
              <div className="flex min-w-0 flex-col gap-0.5">
                <CardTitle>Activité récente</CardTitle>
                <p className="text-xs text-text-tertiary">Derniers runs d&apos;ingestion</p>
              </div>
            </CardHeader>
            <CardBody className="!text-text">
              {loading || !data ? (
                <div className="flex flex-col gap-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <Skeleton key={i} height={36} className="w-full" />
                  ))}
                </div>
              ) : data.activity.length === 0 ? (
                <p className="py-6 text-center text-sm text-text-tertiary">Aucune activité pour le moment.</p>
              ) : (
                <ul className="flex flex-col">
                  {data.activity.map((a) => (
                    <li key={a.id} className="flex gap-3 border-b border-border/60 py-2.5 last:border-b-0">
                      <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-text-secondary [&_svg]:h-3.5 [&_svg]:w-3.5">
                        {activityIcon(a.kind)}
                      </span>
                      <div className="min-w-0 flex-1 leading-tight">
                        <p className="truncate text-sm text-text">
                          <span className="font-medium">{a.actorLabel}</span>
                          {a.targetLabel ? (
                            <span className="text-text-secondary"> — {a.targetLabel}</span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-text-tertiary">{a.message}</p>
                      </div>
                      <span className="shrink-0 self-start text-[11px] tabular-nums text-text-tertiary">
                        {timeAgoFr(a.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </section>
    </div>
  );
}

function KPISkeleton() {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/60 bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <Skeleton width={120} height={14} />
        <Skeleton width={48} height={18} />
      </div>
      <div className="flex items-end justify-between gap-3">
        <Skeleton width={100} height={32} />
      </div>
      <Skeleton width="60%" height={12} />
    </div>
  );
}

function ErrorBanner({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-error-100 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
    >
      <ShieldAlert aria-hidden="true" className="h-4 w-4 shrink-0" />
      <span className="flex-1">Impossible de charger le tableau de bord : {message}</span>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        Réessayer
      </Button>
    </div>
  );
}

function firstName(full: string): string {
  return full.split(' ')[0] ?? full;
}

function degradedCount(sources: SourceHealth[]): number {
  return sources.filter((s) => s.status === 'degraded' || s.status === 'down' || s.status === 'paused').length;
}

function minutesAgoLabel(sources: SourceHealth[]): string {
  const most = sources
    .map((s) => (s.lastRunAt ? Date.parse(s.lastRunAt) : 0))
    .filter((t) => t > 0)
    .sort((a, b) => b - a)[0];
  if (!most) return 'jamais';
  const mins = Math.max(0, Math.round((Date.now() - most) / 60000));
  if (mins < 60) return `${mins} min`;
  return `${Math.round(mins / 60)} h`;
}

function statusColor(s: SourceHealth['status']): string {
  // Kept in sync with STATUS_COLOR in sources/AdminSourcesClient.tsx —
  // healthy = brand secondary, degraded = brand accent.
  switch (s) {
    case 'healthy':
      return '#16C47F';
    case 'degraded':
      return '#FFB400';
    case 'down':
      return '#FF3B30';
    case 'paused':
      return '#A8A8B0';
  }
}

function statusLabel(s: SourceHealth['status']): string {
  switch (s) {
    case 'healthy':
      return 'Actif';
    case 'degraded':
      return 'Dégradé';
    case 'down':
      return 'Erreur';
    case 'paused':
      return 'En pause';
  }
}

function timeAgoFr(iso: string | null): string {
  if (!iso) return 'jamais';
  const t = Date.parse(iso);
  const diff = Date.now() - t;
  if (diff < 60_000) return "il y a quelques secondes";
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `il y a ${hrs} h`;
  const days = Math.round(hrs / 24);
  if (days < 7) return `il y a ${days} j`;
  const weeks = Math.round(days / 7);
  return `il y a ${weeks} sem.`;
}

function formatTodayFr(d: Date): string {
  const days = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const months = [
    'janvier',
    'février',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'août',
    'septembre',
    'octobre',
    'novembre',
    'décembre',
  ];
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function activityIcon(kind: ActivityKind) {
  switch (kind) {
    case 'user_signup':
      return <UserPlus />;
    case 'user_login':
    case 'admin_login':
      return <Users />;
    case 'user_suspended':
      return <AlertTriangle />;
    case 'user_reactivated':
      return <CheckCircle2 />;
    case 'job_saved':
    case 'job_unsaved':
      return <Briefcase />;
    case 'notification_sent':
      return <Bell />;
    case 'notification_failed':
      return <XCircle />;
    case 'source_run_started':
    case 'source_run_completed':
      return <Database />;
    case 'source_run_failed':
      return <ShieldAlert />;
    case 'admin_action':
    default:
      return <Activity />;
  }
}

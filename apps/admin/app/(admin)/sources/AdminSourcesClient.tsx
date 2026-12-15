'use client';

import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Info,
  Pause,
  RefreshCw,
  Timer,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Drawer,
  Skeleton,
  Table,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  type TableColumn,
} from '@jobmarket/ui';
import type { SourceHealth, SourceName } from '@jobmarket/types';
import type { SourceRunHistoryEntry } from '@jobmarket/mock';
import { sourceRepo } from '@/lib/repos';
import { AdminPageShell, PageHeader } from '../../_lib/admin-shell';
import { formatDateTime, formatDurationMs, formatNumber, relativeFromNow } from '../../_lib/format';
import { sourceHue, sourceMonogram, SOURCE_LABELS_LONG } from '../../_lib/source-meta';
import { SourceStatusBadge } from '../../_lib/status';

export function AdminSourcesClient() {
  const [sources, setSources] = useState<SourceHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openDrawerFor, setOpenDrawerFor] = useState<SourceName | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        const res = await sourceRepo.list();
        if (cancelled) return;
        setSources(res);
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
  }, []);

  const lastGlobalSync = useMemo(() => {
    if (sources.length === 0) return null;
    const times = sources.map((s) => s.lastRunAt).filter(Boolean) as string[];
    if (!times.length) return null;
    return times.sort().pop()!;
  }, [sources]);

  const aggregate = useMemo(() => {
    const healthy = sources.filter((s) => s.status === 'healthy').length;
    const degraded = sources.filter((s) => s.status === 'degraded').length;
    const down = sources.filter((s) => s.status === 'down').length;
    const paused = sources.filter((s) => s.status === 'paused').length;
    const activeJobs = sources.reduce((acc, s) => acc + s.jobsActive, 0);
    return { healthy, degraded, down, paused, activeJobs };
  }, [sources]);

  return (
    <AdminPageShell>
      <PageHeader
        eyebrow="Pilotage"
        title="Sources d'agrégation"
        description="État en lecture seule des 9 connecteurs d'ingestion."
        meta={
          lastGlobalSync ? (
            <span className="inline-flex items-center gap-1.5 text-text-tertiary">
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Dernière synchronisation {relativeFromNow(lastGlobalSync)} · {formatDateTime(lastGlobalSync)}
            </span>
          ) : null
        }
      />

      <Card variant="outline" padding="md" className="border-info-200 bg-info-50/40 dark:border-info-500/20 dark:bg-info-500/10">
        <div className="flex items-start gap-3 text-sm">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-info-600 dark:text-info-400" aria-hidden="true" />
          <p className="text-text-secondary">
            Les sources s&apos;exécutent automatiquement toutes les 8 heures via GitHub Actions. La pause
            ou le lancement manuel ne sont pas disponibles depuis l&apos;interface.
          </p>
        </div>
      </Card>

      {!loading && sources.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          <SummaryTile label="Sources" value={`${sources.length}`} icon={<Database className="h-4 w-4" />} accent="primary" />
          <SummaryTile label="Saines" value={`${aggregate.healthy}`} icon={<CheckCircle2 className="h-4 w-4" />} accent="success" />
          <SummaryTile label="Dégradées / en panne" value={`${aggregate.degraded + aggregate.down}`} icon={<AlertTriangle className="h-4 w-4" />} accent={aggregate.degraded + aggregate.down > 0 ? 'warning' : 'neutral'} />
          <SummaryTile label="En pause" value={`${aggregate.paused}`} icon={<Pause className="h-4 w-4" />} accent="neutral" />
          <SummaryTile
            className="col-span-2 sm:col-span-1"
            label="Offres actives"
            value={formatNumber(aggregate.activeJobs)}
            icon={<Activity className="h-4 w-4" />}
            accent="primary"
          />
        </div>
      ) : null}

      {error ? (
        <Card variant="outline" padding="lg">
          <div className="flex items-center gap-3">
            <AlertTriangle className="h-5 w-5 text-error-500" aria-hidden="true" />
            <p className="text-sm text-text-secondary">{error}</p>
          </div>
        </Card>
      ) : loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i} variant="elevated" padding="md">
              <Skeleton variant="text" width="60%" />
              <Skeleton variant="rect" className="mt-3" height={64} />
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {sources.map((s) => (
            <SourceCard
              key={s.name}
              source={s}
              onOpenDrawer={() => setOpenDrawerFor(s.name)}
            />
          ))}
        </div>
      )}

      <SourceDetailDrawer
        source={sources.find((s) => s.name === openDrawerFor) ?? null}
        onClose={() => setOpenDrawerFor(null)}
      />
    </AdminPageShell>
  );
}

// Health dots use the brand palette rather than raw iOS system colors so the
// admin's status indicators feel like part of the JobMarket tri-color system:
//   healthy  → secondary green (#16C47F)
//   degraded → accent amber   (#FFB400)  — needs attention, not yet broken
//   down     → error red      (kept iOS system red for max recognition)
//   paused   → neutral gray   (kept as before)
const STATUS_COLOR: Record<SourceHealth['status'], string> = {
  healthy: '#16C47F',
  degraded: '#FFB400',
  down: '#FF3B30',
  paused: '#8E8E93',
};

function SourceCard({
  source,
  onOpenDrawer,
}: {
  source: SourceHealth;
  onOpenDrawer: () => void;
}) {
  const hue = sourceHue(source.name);

  return (
    <Card
      variant="elevated"
      padding="none"
      className="group relative flex flex-col overflow-hidden transition-shadow hover:shadow-md"
    >
      <span
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-0.5"
        style={{ background: `linear-gradient(90deg, ${STATUS_COLOR[source.status]} 0%, hsl(${hue}deg 65% 60%) 100%)` }}
      />

      <button
        type="button"
        onClick={onOpenDrawer}
        aria-label={`Ouvrir les détails de ${SOURCE_LABELS_LONG[source.name]}`}
        className="relative flex flex-col gap-3 p-4 text-left sm:p-5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-primary-500/30"
      >
        <div className="flex items-start gap-3">
          <div
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold"
            style={{
              backgroundColor: `hsl(${hue}deg 80% 94%)`,
              color: `hsl(${hue}deg 55% 30%)`,
            }}
          >
            {sourceMonogram(source.name)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h2 className="truncate text-sm font-semibold text-text">{SOURCE_LABELS_LONG[source.name]}</h2>
              <SourceStatusBadge status={source.status} />
            </div>
            <p className="mt-0.5 truncate text-xs text-text-tertiary">
              {source.rateLimitCaption ?? 'API publique'}
            </p>
          </div>
        </div>

        {source.status !== 'paused' && source.lastErrorMessage ? (
          <div className="flex items-start gap-2 rounded-md border border-error-100 bg-error-50 px-2.5 py-1.5 text-xs text-error-700 dark:border-error-500/20 dark:bg-error-500/10 dark:text-error-300">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="line-clamp-2">{source.lastErrorMessage}</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-2 rounded-lg bg-surface-muted/70 p-2.5">
          <div className="min-w-0">
            <div className="text-[10px] font-medium uppercase tracking-wide text-text-tertiary">
              Offres
            </div>
            <div className="mt-0.5 text-sm font-semibold tabular-nums text-text">
              {formatNumber(source.jobsActive)}
            </div>
          </div>
        </div>

        <div>
          <p className="text-xs text-text-tertiary">Dernier run</p>
          <p className="mt-0.5 text-sm text-text tabular-nums">{relativeFromNow(source.lastRunAt)}</p>
          <p className="mt-0.5 text-xs text-text-tertiary">
            Durée moyenne {formatDurationMs(source.avgRunDurationMs)}
          </p>
        </div>
      </button>
    </Card>
  );
}

type TileAccent = 'primary' | 'success' | 'warning' | 'neutral';

const TILE_ACCENT_CLASSES: Record<TileAccent, string> = {
  primary: 'bg-primary-500/10 text-primary-600 dark:text-primary-400',
  success: 'bg-success-500/10 text-success-600 dark:text-success-400',
  warning: 'bg-warning-500/10 text-warning-600 dark:text-warning-400',
  neutral: 'bg-surface-muted text-text-secondary',
};

function SummaryTile({
  label,
  value,
  icon,
  accent = 'primary',
  className,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent?: TileAccent;
  className?: string;
}) {
  return (
    <div className={`flex items-center gap-3 rounded-xl border border-border/60 bg-surface p-3 shadow-xs ${className ?? ''}`}>
      <span className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${TILE_ACCENT_CLASSES[accent]}`}>{icon}</span>
      <div className="min-w-0">
        <div className="text-xs font-medium uppercase tracking-wide text-text-tertiary">{label}</div>
        <div className="text-lg font-semibold tabular-nums text-text">{value}</div>
      </div>
    </div>
  );
}

function SourceDetailDrawer({
  source,
  onClose,
}: {
  source: SourceHealth | null;
  onClose: () => void;
}) {
  const [history, setHistory] = useState<SourceRunHistoryEntry[] | null>(null);

  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    const run = async () => {
      setHistory(null);
      try {
        const entries = await sourceRepo.runsFor?.(source.name, 20);
        if (!cancelled) setHistory(entries ?? []);
      } catch {
        if (!cancelled) setHistory([]);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [source]);

  if (!source) return null;

  const runColumns: TableColumn<SourceRunHistoryEntry>[] = [
    {
      id: 'startedAt',
      header: 'Démarré',
      cell: (r) => <span className="whitespace-nowrap text-sm tabular-nums">{formatDateTime(r.startedAt)}</span>,
    },
    {
      id: 'status',
      header: 'Statut',
      cell: (r) => (
        <Badge size="sm" variant={r.status === 'ok' ? 'success' : r.status === 'error' ? 'error' : 'neutral'} dot>
          {r.status === 'ok' ? 'Succès' : r.status === 'error' ? 'Échec' : 'Ignoré'}
        </Badge>
      ),
    },
    {
      id: 'fetched',
      header: 'Récupérées',
      align: 'end',
      cell: (r) => <span className="tabular-nums text-text-secondary">{r.fetched}</span>,
      hideBelow: 'sm',
    },
    {
      id: 'valid',
      header: 'Valides',
      align: 'end',
      cell: (r) => <span className="tabular-nums text-text-secondary">{r.valid}</span>,
      hideBelow: 'sm',
    },
    {
      id: 'inserted',
      header: 'Ajoutées',
      align: 'end',
      cell: (r) => <span className="tabular-nums text-success-600 dark:text-success-400">+{r.inserted}</span>,
    },
    {
      id: 'updated',
      header: 'M.A.J.',
      align: 'end',
      cell: (r) => <span className="tabular-nums text-text-secondary">{r.updated}</span>,
      hideBelow: 'md',
    },
    {
      id: 'expired',
      header: 'Expirées',
      align: 'end',
      cell: (r) => <span className="tabular-nums text-text-tertiary">{r.expired}</span>,
      hideBelow: 'md',
    },
    {
      id: 'duration',
      header: 'Durée',
      cell: (r) => <span className="tabular-nums">{formatDurationMs(r.durationMs)}</span>,
      hideBelow: 'md',
    },
    {
      id: 'message',
      header: 'Message',
      cell: (r) => (
        <span className="truncate text-xs text-text-tertiary" title={r.message ?? ''}>
          {r.message ?? '—'}
        </span>
      ),
      hideBelow: 'lg',
    },
  ];

  return (
    <Drawer
      open
      onClose={onClose}
      side="right"
      size="full"
      title={SOURCE_LABELS_LONG[source.name]}
      description={source.rateLimitCaption ?? undefined}
      footer={
        <Button variant="ghost" size="md" onClick={onClose}>
          Fermer
        </Button>
      }
    >
      <div className="space-y-5 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <SourceStatusBadge status={source.status} />
          <Badge variant="default" size="md">
            {source.jobsActive.toLocaleString('fr-FR')} offres actives
          </Badge>
        </div>

        {source.lastErrorMessage ? (
          <Card variant="outline" padding="sm" className="border-error-200 bg-error-50/40 dark:border-error-500/20 dark:bg-error-500/10">
            <div className="flex items-start gap-2 text-sm text-error-700 dark:text-error-300">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium">Dernière erreur</p>
                <p className="mt-0.5">{source.lastErrorMessage}</p>
                <p className="mt-1 text-xs text-error-600/80 dark:text-error-400/80">
                  Survenue {relativeFromNow(source.lastErrorAt)}
                </p>
              </div>
            </div>
          </Card>
        ) : null}

        <Tabs defaultValue="overview">
          <TabsList>
            <TabsTrigger value="overview">Aperçu</TabsTrigger>
            <TabsTrigger value="history">Historique</TabsTrigger>
            <TabsTrigger value="config">Configuration</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-surface-muted/40 p-3 sm:grid-cols-3">
                <Fact label="Dernier run" icon={<Timer className="h-3.5 w-3.5" />}>
                  {formatDateTime(source.lastRunAt)}
                </Fact>
                <Fact label="Dernier succès" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
                  {formatDateTime(source.lastSuccessAt)}
                </Fact>
                <Fact label="Durée moyenne" icon={<Activity className="h-3.5 w-3.5" />}>
                  {formatDurationMs(source.avgRunDurationMs)}
                </Fact>
                <Fact label="Offres / dernier run">
                  +{formatNumber(source.jobsFetchedLastRun)}
                </Fact>
                <Fact label="Offres actives">{formatNumber(source.jobsActive)}</Fact>
                <Fact label="Quota / cadence">{source.rateLimitCaption ?? '—'}</Fact>
              </dl>
            </div>
          </TabsContent>

          <TabsContent value="history">
            <div className="space-y-3">
              <p className="text-xs text-text-tertiary">Les 20 derniers runs de la source.</p>
              {history === null ? (
                <div className="space-y-2">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Skeleton key={i} height={36} />
                  ))}
                </div>
              ) : (
                <Table
                  columns={runColumns}
                  rows={history}
                  rowKey={(r) => r.id}
                  empty="Aucun historique de run."
                />
              )}
            </div>
          </TabsContent>

          <TabsContent value="config">
            <div className="space-y-4">
              <section>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Quotas & cadence</h4>
                <div className="rounded-lg border border-border bg-surface p-3">
                  <p className="text-sm text-text">{source.rateLimitCaption ?? 'Sans quota explicite'}</p>
                  <p className="mt-0.5 text-xs text-text-tertiary">
                    Planification : runs périodiques toutes les 8 heures via GitHub Actions.
                  </p>
                </div>
              </section>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </Drawer>
  );
}

function Fact({ label, icon, children }: { label: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-text-tertiary">
        {icon}
        {label}
      </dt>
      <dd className="mt-0.5 truncate text-sm text-text">{children}</dd>
    </div>
  );
}

'use client';

import {
  AlertCircle,
  ArrowUpRight,
  Briefcase,
  Copy,
  ExternalLink,
  Eye,
  FileWarning,
  Filter,
  MapPin,
  MoreHorizontal,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  Chip,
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
  type TableSort,
  useToast,
} from '@jobmarket/ui';
import type { ContractType, JobView, Pagination as PaginationT, SourceName } from '@jobmarket/types';
import { jobRepo } from '@/lib/repos';
import { AdminPageShell, FilterBar, PageHeader } from '../../_lib/admin-shell';
import { formatDate, formatDateTime, formatNumber, formatSalary, safeExternalUrl, truncate } from '../../_lib/format';
import { SourceBadge } from '../../_lib/status';
import { ALL_SOURCE_NAMES, SOURCE_LABELS } from '../../_lib/source-meta';

type PostedWithin = '1' | '7' | '30' | 'all';

const CONTRACT_LABELS: Record<ContractType, string> = {
  full_time: 'Temps plein',
  part_time: 'Temps partiel',
  contract: 'Mission / Contrat',
  internship: 'Stage',
  temporary: 'Intérim',
  other: 'Autre',
};

const COUNTRY_OPTIONS = ['FR', 'CA', 'GB', 'DE', 'BE', 'CH', 'LU', 'US', 'NL', 'ES'] as const;

const PAGE_SIZE = 25;

export function AdminJobsClient() {
  const toast = useToast();

  const [query, setQuery] = useState('');
  const [sources, setSources] = useState<SourceName[]>([]);
  const [countries, setCountries] = useState<string[]>([]);
  const [contracts, setContracts] = useState<ContractType[]>([]);
  const [postedWithin, setPostedWithin] = useState<PostedWithin>('all');

  const [sort, setSort] = useState<TableSort>({ columnId: 'posted_date', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [refreshKey, setRefreshKey] = useState(0);
  const [drawerJob, setDrawerJob] = useState<JobView | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const [data, setData] = useState<PaginationT<JobView> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);
      const sortBy: 'posted_date' | 'salary' | 'company' =
        sort.columnId === 'salary'
          ? 'salary'
          : sort.columnId === 'source'
            ? 'company'
            : 'posted_date';
      try {
        const res = await jobRepo.list({
          filters: {
            query: query.trim() || undefined,
            sources: sources.length ? sources : undefined,
            countries: countries.length ? countries : undefined,
            contractTypes: contracts.length ? contracts : undefined,
            postedWithin: postedWithin === 'all' ? null : (Number(postedWithin) as 1 | 7 | 30),
          },
          sort: { by: sortBy, direction: sort.direction },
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
  }, [query, sources, countries, contracts, postedWithin, sort, page, refreshKey]);

  const rows = data?.items ?? [];
  const total = data?.total ?? 0;

  const activeFiltersCount =
    (query ? 1 : 0) +
    sources.length +
    countries.length +
    contracts.length +
    (postedWithin !== 'all' ? 1 : 0);

  function toggleSource(name: SourceName) {
    setSources((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
    setPage(1);
  }
  function toggleCountry(c: string) {
    setCountries((prev) => (prev.includes(c) ? prev.filter((n) => n !== c) : [...prev, c]));
    setPage(1);
  }
  function toggleContract(c: ContractType) {
    setContracts((prev) => (prev.includes(c) ? prev.filter((n) => n !== c) : [...prev, c]));
    setPage(1);
  }
  function clearAll() {
    setQuery('');
    setSources([]);
    setCountries([]);
    setContracts([]);
    setPostedWithin('all');
    setPage(1);
  }

  function copyId(id: string) {
    if (typeof navigator === 'undefined' || !navigator.clipboard) {
      toast.show({ title: "Impossible de copier l'identifiant", variant: 'warning' });
      return;
    }
    void navigator.clipboard.writeText(id);
    toast.show({ title: 'Identifiant copié', variant: 'success' });
  }

  const columns: TableColumn<JobView>[] = [
    {
      id: 'title',
      header: 'Offre',
      cell: (row) => (
        <div className="flex min-w-0 flex-col">
          <span className="line-clamp-2 max-w-[420px] text-sm font-medium leading-snug text-text">{row.title}</span>
          <span className="mt-0.5 truncate text-xs text-text-tertiary">
            {row.company ?? 'Entreprise non communiquée'}
          </span>
        </div>
      ),
      className: 'min-w-[260px]',
    },
    {
      id: 'source',
      header: 'Source',
      sortable: true,
      cell: (row) => <SourceBadge name={row.source_name} />,
      hideBelow: 'sm',
    },
    {
      id: 'country',
      header: 'Pays',
      cell: (row) => (
        <span className="text-sm tabular-nums text-text">
          {row.location.country ?? '—'}
          {row.location.city ? <span className="text-text-tertiary"> · {row.location.city}</span> : null}
        </span>
      ),
      hideBelow: 'md',
    },
    {
      id: 'contract',
      header: 'Contrat',
      cell: (row) =>
        row.contract_type ? (
          <Badge variant="default" size="sm">
            {CONTRACT_LABELS[row.contract_type]}
          </Badge>
        ) : (
          <span className="text-text-tertiary">—</span>
        ),
      hideBelow: 'md',
    },
    {
      id: 'salary',
      header: 'Salaire',
      sortable: true,
      cell: (row) => (
        <span className="whitespace-nowrap text-sm tabular-nums text-text">
          {formatSalary({
            min: row.salary_min,
            max: row.salary_max,
            currency: row.salary_currency,
            period: row.salary_period,
          })}
        </span>
      ),
      hideBelow: 'lg',
    },
    {
      id: 'posted_date',
      header: 'Publié',
      sortable: true,
      cell: (row) => (
        <span className="whitespace-nowrap text-sm tabular-nums text-text-secondary">
          {formatDate(row.posted_date)}
        </span>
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
              <IconButton aria-label={`Actions pour ${row.title}`} size="sm" variant="ghost">
                <MoreHorizontal />
              </IconButton>
            }
          >
            <DropdownMenuItem leftIcon={<Eye />} onSelect={() => setDrawerJob(row)}>
              Voir le détail
            </DropdownMenuItem>
            <DropdownMenuItem
              leftIcon={<ExternalLink />}
              onSelect={() => {
                const safe = safeExternalUrl(row.source_url);
                if (safe && typeof window !== 'undefined') {
                  window.open(safe, '_blank', 'noopener,noreferrer');
                }
              }}
              disabled={!safeExternalUrl(row.source_url)}
            >
              Voir sur la source officielle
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

  return (
    <AdminPageShell>
      <PageHeader
        eyebrow="Plateforme"
        title="Offres ingérées"
        description={
          total > 0
            ? `${formatNumber(total)} offre${total > 1 ? 's' : ''} dans le catalogue.`
            : 'Catalogue agrégé depuis les 9 sources connectées.'
        }
      />

      <FilterBar>
        <div className="flex w-full min-w-0 items-center gap-2 sm:max-w-md">
          <SearchInput
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            onClear={() => {
              setQuery('');
              setPage(1);
            }}
            placeholder="Rechercher par titre, entreprise…"
            size="sm"
          />
        </div>
        <div className="hidden flex-wrap items-center gap-2 lg:flex">
          <Select
            size="sm"
            aria-label="Période de publication"
            className="w-[180px]"
            value={postedWithin}
            onChange={(e) => {
              setPostedWithin(e.target.value as PostedWithin);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'Publié · toutes dates' },
              { value: '1', label: 'Dernières 24 h' },
              { value: '7', label: 'Derniers 7 jours' },
              { value: '30', label: 'Derniers 30 jours' },
            ]}
          />
        </div>
        <div className="ml-auto flex items-center gap-2">
          {activeFiltersCount > 0 ? (
            <Button variant="ghost" size="sm" onClick={clearAll}>
              Effacer ({activeFiltersCount})
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Filter className="h-4 w-4" />}
            onClick={() => setShowFilters((v) => !v)}
          >
            {showFilters ? 'Masquer les filtres' : 'Affiner'}
          </Button>
        </div>

        {showFilters ? (
          <div className="mt-2 w-full border-t border-border pt-3">
            <FilterChipsGroup label="Source">
              {ALL_SOURCE_NAMES.map((s) => (
                <Chip key={s} size="sm" selected={sources.includes(s)} onClick={() => toggleSource(s)}>
                  {SOURCE_LABELS[s]}
                </Chip>
              ))}
            </FilterChipsGroup>
            <FilterChipsGroup label="Pays">
              {COUNTRY_OPTIONS.map((c) => (
                <Chip key={c} size="sm" selected={countries.includes(c)} onClick={() => toggleCountry(c)}>
                  {c}
                </Chip>
              ))}
            </FilterChipsGroup>
            <FilterChipsGroup label="Contrat">
              {(Object.keys(CONTRACT_LABELS) as ContractType[]).map((c) => (
                <Chip key={c} size="sm" selected={contracts.includes(c)} onClick={() => toggleContract(c)}>
                  {CONTRACT_LABELS[c]}
                </Chip>
              ))}
            </FilterChipsGroup>
            <div className="mt-3 flex flex-wrap gap-2 lg:hidden">
              <div className="w-[180px]">
                <Select
                  size="sm"
                  aria-label="Période"
                  value={postedWithin}
                  onChange={(e) => {
                    setPostedWithin(e.target.value as PostedWithin);
                    setPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'Publié · toutes dates' },
                    { value: '1', label: 'Dernières 24 h' },
                    { value: '7', label: 'Derniers 7 jours' },
                    { value: '30', label: 'Derniers 30 jours' },
                  ]}
                />
              </div>
            </div>
          </div>
        ) : null}
      </FilterBar>

      {error ? (
        <Card variant="outline" padding="lg">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-error-500/10 text-error-600">
              <AlertCircle className="h-5 w-5" />
            </span>
            <div className="flex-1">
              <h3 className="text-sm font-semibold text-text">Impossible de charger les offres</h3>
              <p className="mt-0.5 text-sm text-text-secondary">{error}</p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setPage(1);
                setRefreshKey((k) => k + 1);
              }}
            >
              Réessayer
            </Button>
          </div>
        </Card>
      ) : loading && !data ? (
        <JobsTableSkeleton />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={<FileWarning />}
          title="Aucune offre ne correspond"
          description="Ajustez vos filtres pour explorer le catalogue."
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
            sort={sort}
            onSortChange={setSort}
            onRowClick={(r) => setDrawerJob(r)}
            stickyHeader
            mobileCardRender={(row) => (
              <article className="flex flex-col gap-2">
                <header className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="line-clamp-2 text-sm font-medium leading-snug text-text">{row.title}</h3>
                    <p className="mt-0.5 truncate text-xs text-text-tertiary">{row.company ?? '—'}</p>
                  </div>
                </header>
                <div className="flex flex-wrap items-center gap-1.5">
                  <SourceBadge name={row.source_name} />
                  {row.contract_type ? (
                    <Badge variant="default" size="sm">
                      {CONTRACT_LABELS[row.contract_type]}
                    </Badge>
                  ) : null}
                </div>
                <dl className="grid grid-cols-2 gap-y-1 text-xs">
                  <dt className="text-text-tertiary">Pays</dt>
                  <dd className="text-right text-text-secondary tabular-nums">{row.location.country ?? '—'}</dd>
                  <dt className="text-text-tertiary">Salaire</dt>
                  <dd className="text-right text-text-secondary tabular-nums">
                    {formatSalary({
                      min: row.salary_min,
                      max: row.salary_max,
                      currency: row.salary_currency,
                      period: row.salary_period,
                    })}
                  </dd>
                  <dt className="text-text-tertiary">Publié</dt>
                  <dd className="text-right text-text-secondary tabular-nums">{formatDate(row.posted_date)}</dd>
                </dl>
              </article>
            )}
          />
          <div className="border-t border-border bg-surface px-4 py-3">
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
          </div>
        </Card>
      )}

      <JobDetailDrawer
        job={drawerJob}
        onClose={() => setDrawerJob(null)}
      />
    </AdminPageShell>
  );
}

function FilterChipsGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2">
      <span className="mr-1 text-xs font-medium uppercase tracking-wide text-text-tertiary">{label}</span>
      {children}
    </div>
  );
}

function JobsTableSkeleton() {
  return (
    <Card variant="elevated" padding="none" className="overflow-hidden">
      <div className="hidden md:block">
        <div className="border-b border-border bg-surface-muted px-4 py-3">
          <Skeleton variant="text" width="40%" />
        </div>
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="grid grid-cols-[28px_3fr_1.2fr_0.8fr_1fr_1fr_0.8fr_36px] items-center gap-3 border-b border-border px-4 py-3 last:border-b-0">
            <Skeleton variant="rect" height={18} width={18} className="rounded" />
            <div className="space-y-1.5">
              <Skeleton variant="text" width="85%" />
              <Skeleton variant="text" width="40%" />
            </div>
            <Skeleton variant="text" width="70%" />
            <Skeleton variant="text" width="50%" />
            <Skeleton variant="text" width="70%" />
            <Skeleton variant="text" width="60%" />
            <Skeleton variant="text" width="70%" />
            <Skeleton variant="circle" width={28} height={28} />
          </div>
        ))}
      </div>
      <div className="space-y-3 p-3 md:hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-border p-3">
            <Skeleton variant="text" lines={2} />
            <div className="mt-2 flex gap-2">
              <Skeleton variant="rect" width={64} height={20} />
              <Skeleton variant="rect" width={84} height={20} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function JobDetailDrawer({
  job,
  onClose,
}: {
  job: JobView | null;
  onClose: () => void;
}) {
  if (!job) return null;

  // Scheme-gated source link — never hand a raw third-party URL to href/window.open.
  const safeSourceUrl = safeExternalUrl(job.source_url);

  return (
    <Drawer
      open
      onClose={onClose}
      side="right"
      size="full"
      title={<span className="line-clamp-2">{job.title}</span>}
      description={job.company ?? undefined}
      footer={
        <Button
          variant="secondary"
          size="md"
          leftIcon={<ExternalLink className="h-4 w-4" />}
          disabled={!safeSourceUrl}
          onClick={() => {
            if (safeSourceUrl) window.open(safeSourceUrl, '_blank', 'noopener,noreferrer');
          }}
        >
          Source officielle
        </Button>
      }
    >
      <div className="space-y-5 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <SourceBadge name={job.source_name} />
          {job.contract_type ? <Badge size="sm">{CONTRACT_LABELS[job.contract_type]}</Badge> : null}
          {job.is_remote ? (
            <Badge size="sm" variant="info">
              {job.is_remote === 'remote' ? 'Télétravail' : job.is_remote === 'hybrid' ? 'Hybride' : 'Sur site'}
            </Badge>
          ) : null}
        </div>

        <dl className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-surface-muted/40 p-3 sm:grid-cols-2">
          <Fact label="Localisation" icon={<MapPin className="h-3.5 w-3.5" />}>
            {[job.location.city, job.location.region, job.location.country].filter(Boolean).join(' · ') || '—'}
          </Fact>
          <Fact label="Salaire" icon={<Briefcase className="h-3.5 w-3.5" />}>
            {formatSalary({
              min: job.salary_min,
              max: job.salary_max,
              currency: job.salary_currency,
              period: job.salary_period,
            })}
          </Fact>
          <Fact label="Publié le">{formatDateTime(job.posted_date)}</Fact>
          <Fact label="Première détection">{formatDateTime(job.first_seen_at)}</Fact>
          <Fact label="Dernière détection">{formatDateTime(job.last_seen_at)}</Fact>
          <Fact label="Catégorie">{job.category ?? '—'}</Fact>
        </dl>

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Description</h3>
          <div className="whitespace-pre-line rounded-lg border border-border bg-surface p-3 text-sm leading-relaxed text-text-secondary">
            {job.description?.trim() || 'Pas de description fournie par la source.'}
          </div>
        </section>

        {job.source_url ? (
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">URL source</h3>
            {safeSourceUrl ? (
              <a
                href={safeSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group inline-flex items-center gap-1.5 break-all text-sm text-primary-600 hover:underline dark:text-primary-400"
              >
                {truncate(job.source_url, 100)}
                <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </a>
            ) : (
              // Non-http(s) scheme (e.g. javascript:) — show as inert text, never a link.
              <span className="break-all text-sm text-text-secondary" title="Schéma d'URL non pris en charge">
                {truncate(job.source_url, 100)}
              </span>
            )}
          </section>
        ) : null}

        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">Identifiants</h3>
          <dl className="space-y-1.5 text-sm">
            <IdRow label="ID interne" value={job.id} />
            <IdRow label="ID source" value={job.source_external_id} />
            <IdRow label="Empreinte" value={job.fingerprint} />
          </dl>
        </section>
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

function IdRow({ label, value }: { label: string; value: string }) {
  const toast = useToast();
  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-surface-muted/60 px-2.5 py-1.5">
      <span className="text-xs uppercase tracking-wide text-text-tertiary">{label}</span>
      <div className="flex min-w-0 items-center gap-1.5">
        <code className="truncate text-xs text-text">{value}</code>
        <IconButton
          aria-label={`Copier ${label}`}
          size="sm"
          variant="ghost"
          onClick={() => {
            if (typeof navigator !== 'undefined' && navigator.clipboard) {
              void navigator.clipboard.writeText(value);
              toast.show({ title: 'Copié', variant: 'success' });
            }
          }}
        >
          <Copy />
        </IconButton>
      </div>
    </div>
  );
}

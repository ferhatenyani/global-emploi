'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Filter,
  Mail,
  MessageCircle,
  MoreHorizontal,
  RefreshCcw,
  ShieldCheck,
  ShieldOff,
  Users as UsersIcon,
  X,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Chip,
  Drawer,
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  EmptyState,
  FormField,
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
import { adminRepo, userRepo } from '@/lib/repos';
import {
  PROFESSIONAL_DOMAINS,
  PROFESSIONAL_DOMAIN_LABELS_FR,
  type ProfessionalDomain,
  type Pagination as PaginationT,
  type User,
} from '@jobmarket/types';
import { AdminPageShell, PageHeader } from '../../_lib/admin-shell';
import { formatDate } from '../../_lib/format';
import {
  USER_STATUS_LABELS,
  userStatusVariant,
  type ChannelFilter,
  type SignupBucket,
} from './_lib/user-meta';

const PAGE_SIZE = 25;

const SIGNUP_OPTIONS: { value: SignupBucket; label: string }[] = [
  { value: 'all', label: 'Toutes les périodes' },
  { value: 'week', label: 'Cette semaine' },
  { value: 'month', label: 'Ce mois-ci' },
  { value: 'year', label: 'Cette année' },
];

const CHANNEL_OPTIONS: { value: ChannelFilter; label: string }[] = [
  { value: 'all', label: 'Tous les canaux' },
  { value: 'whatsapp', label: 'WhatsApp activé' },
  { value: 'email', label: 'Email activé' },
  { value: 'none', label: 'Aucun canal' },
];

function useDebounced<T>(value: T, delay = 200): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

export function AdminUsersClient() {
  const router = useRouter();
  const toast = useToast();

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebounced(query, 220);
  const [signup, setSignup] = useState<SignupBucket>('all');
  const [channel, setChannel] = useState<ChannelFilter>('all');
  const [domains, setDomains] = useState<ProfessionalDomain[]>([]);

  const [sort, setSort] = useState<TableSort>({ columnId: 'createdAt', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [data, setData] = useState<PaginationT<User> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const hasActiveFilters =
    !!debouncedQuery.trim() ||
    signup !== 'all' ||
    channel !== 'all' ||
    domains.length > 0;

  const resetFilters = () => {
    setQuery('');
    setSignup('all');
    setChannel('all');
    setDomains([]);
    setPage(1);
  };

  const filterKey = `${debouncedQuery}|${signup}|${channel}|${domains.join(',')}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (filterKey !== prevFilterKey) {
    setPrevFilterKey(filterKey);
    setPage(1);
  }

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError(null);

      // Map the UI sort column to the DB column (whitelist enforced by UserSort).
      const sortBy: 'created_at' | 'full_name' | 'email' =
        sort.columnId === 'fullName' ? 'full_name'
        : sort.columnId === 'email' ? 'email'
        : 'created_at';

      // Signup bucket → ISO cutoff (server-side createdSince filter).
      const now = Date.now();
      const days = signup === 'week' ? 7 : signup === 'month' ? 31 : signup === 'year' ? 365 : null;
      const createdSince = days == null ? undefined : new Date(now - days * 86_400_000).toISOString();

      // Channel filter maps 1:1 to the repo's notifyChannel; 'all' → undefined.
      const notifyChannel =
        channel === 'email' ? 'email'
        : channel === 'whatsapp' ? 'whatsapp'
        : channel === 'none' ? 'none'
        : undefined;

      try {
        const res = await userRepo.list({
          filters: {
            query: debouncedQuery.trim() || undefined,
            domainSlugs: domains.length > 0 ? domains : undefined,
            notifyChannel,
            createdSince,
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
        setError(e instanceof Error ? e.message : 'Impossible de charger les utilisateurs.');
        setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [debouncedQuery, signup, channel, domains, sort, page, refreshKey]);

  const handleSetRole = async (user: User, role: 'user' | 'admin') => {
    try {
      await adminRepo.setRole?.(user.id, role);
      toast.show({ variant: 'success', title: 'Rôle mis à jour' });
      setRefreshKey((k) => k + 1);
    } catch (e) {
      toast.show({
        variant: 'error',
        title: 'Échec',
        description: e instanceof Error ? e.message : '',
      });
    }
  };

  const columns: TableColumn<User>[] = [
    {
      id: 'fullName',
      header: 'Utilisateur',
      sortable: true,
      mobileLabel: 'Utilisateur',
      cell: (row) => (
        <div className="flex items-center gap-3 min-w-0">
          <Avatar name={row.fullName} src={row.avatarUrl} size="sm" />
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-sm font-medium text-text">{row.fullName}</span>
            <span className="truncate text-xs text-text-tertiary md:hidden">{row.email}</span>
            {row.profile.headline ? (
              <span className="hidden truncate text-xs text-text-tertiary md:inline">{row.profile.headline}</span>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      id: 'email',
      header: 'Email',
      sortable: true,
      mobileLabel: 'Email',
      hideBelow: 'lg',
      cell: (row) => <span className="truncate text-sm text-text-secondary">{row.email}</span>,
    },
    {
      id: 'domain',
      header: 'Domaine',
      hideBelow: 'md',
      cell: (row) => (
        <span className="text-sm text-text-secondary">
          {PROFESSIONAL_DOMAIN_LABELS_FR[row.profile.domain]}
        </span>
      ),
    },
    {
      id: 'createdAt',
      header: 'Inscrit le',
      sortable: true,
      hideBelow: 'md',
      cell: (row) => (
        <span className="text-sm text-text-secondary tabular-nums">{formatDate(row.createdAt)}</span>
      ),
    },
    {
      id: 'channels',
      header: 'Canaux',
      hideBelow: 'sm',
      cell: (row) => <ChannelPills user={row} />,
    },
    {
      id: 'role',
      header: 'Rôle',
      cell: (row) => (
        <Badge variant={row.role === 'admin' ? 'info' : 'neutral'} size="sm">
          {row.role === 'admin' ? 'Admin' : 'Utilisateur'}
        </Badge>
      ),
    },
    {
      id: 'status',
      header: 'Statut',
      cell: (row) => (
        <Badge variant={userStatusVariant(row.status)} size="sm" dot>
          {USER_STATUS_LABELS[row.status]}
        </Badge>
      ),
    },
    {
      id: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'end',
      className: 'w-12',
      cell: (row) => (
        <div onClick={(e) => e.stopPropagation()} className="flex justify-end">
          <DropdownMenu
            align="end"
            trigger={
              <IconButton aria-label={`Actions pour ${row.fullName}`} variant="ghost" size="sm">
                <MoreHorizontal />
              </IconButton>
            }
          >
            <DropdownMenuItem onSelect={() => router.push(`/users/${row.id}`)}>
              Voir le détail
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {row.role === 'admin' ? (
              <DropdownMenuItem
                leftIcon={<ShieldOff />}
                onSelect={() => handleSetRole(row, 'user')}
              >
                Rétrograder utilisateur
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                leftIcon={<ShieldCheck />}
                onSelect={() => handleSetRole(row, 'admin')}
              >
                Promouvoir admin
              </DropdownMenuItem>
            )}
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const totalSummary = data ? data.total : 0;

  return (
    <AdminPageShell>
      <PageHeader
        eyebrow="Comptes"
        title="Utilisateurs"
        description={`${totalSummary.toLocaleString('fr-FR')} utilisateur${totalSummary > 1 ? 's' : ''} actuellement gérés par la plateforme.`}
      />

      <section
        aria-label="Filtres"
        className="rounded-xl border border-border/60 bg-surface p-3 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <SearchInput
              size="sm"
              placeholder="Rechercher par nom, email…"
              value={query}
              onChange={(e) => setQuery(e.currentTarget.value)}
              onClear={() => setQuery('')}
              aria-label="Rechercher des utilisateurs"
            />
          </div>

          <div className="hidden flex-wrap items-center gap-2 md:flex">
            <div className="w-44">
              <Select
                size="sm"
                aria-label="Période d'inscription"
                value={signup}
                onChange={(e) => setSignup(e.currentTarget.value as SignupBucket)}
                options={SIGNUP_OPTIONS}
              />
            </div>
            <div className="w-44">
              <Select
                size="sm"
                aria-label="Canaux de notification"
                value={channel}
                onChange={(e) => setChannel(e.currentTarget.value as ChannelFilter)}
                options={CHANNEL_OPTIONS}
              />
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Filter aria-hidden className="h-4 w-4" />}
            onClick={() => setFiltersOpen(true)}
            className="md:hidden"
          >
            Filtres
            {hasActiveFilters ? (
              <Badge variant="primary" size="sm">
                ●
              </Badge>
            ) : null}
          </Button>

          {hasActiveFilters ? (
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<X aria-hidden className="h-4 w-4" />}
              onClick={resetFilters}
            >
              Effacer les filtres
            </Button>
          ) : null}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-medium uppercase tracking-wider text-text-tertiary">
            Domaines
          </span>
          {PROFESSIONAL_DOMAINS.map((d) => {
            const on = domains.includes(d);
            return (
              <Chip
                key={d}
                size="sm"
                selected={on}
                onClick={() =>
                  setDomains((prev) => (on ? prev.filter((x) => x !== d) : [...prev, d]))
                }
              >
                {PROFESSIONAL_DOMAIN_LABELS_FR[d]}
              </Chip>
            );
          })}
        </div>
      </section>

      {loading ? (
        <UsersSkeleton />
      ) : error ? (
        <Card variant="outline" padding="lg">
          <EmptyState
            icon={<AlertCircle />}
            title="Impossible de charger les utilisateurs"
            description={error}
            action={
              <Button
                variant="primary"
                leftIcon={<RefreshCcw className="h-4 w-4" />}
                onClick={() => setRefreshKey((k) => k + 1)}
              >
                Réessayer
              </Button>
            }
          />
        </Card>
      ) : data && data.items.length > 0 ? (
        <>
          <Table<User>
            columns={columns}
            rows={data.items}
            rowKey={(u) => u.id}
            sort={sort}
            onSortChange={setSort}
            onRowClick={(u) => router.push(`/users/${u.id}`)}
            mobileCardRender={(u) => (
              <UserMobileCard
                user={u}
                onOpen={() => router.push(`/users/${u.id}`)}
              />
            )}
          />

          <Pagination
            page={data.page}
            pageSize={data.pageSize}
            total={data.total}
            onPageChange={setPage}
          />
        </>
      ) : (
        <Card variant="outline" padding="lg">
          <EmptyState
            icon={<UsersIcon />}
            title="Aucun utilisateur ne correspond aux filtres"
            description="Essayez d'élargir vos critères ou réinitialisez les filtres pour repartir d'une vue complète."
            action={
              hasActiveFilters ? (
                <Button variant="primary" onClick={resetFilters}>
                  Réinitialiser les filtres
                </Button>
              ) : undefined
            }
          />
        </Card>
      )}

      <Drawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        side="bottom"
        title="Filtres"
        description="Affinez la liste d'utilisateurs."
        aria-label="Filtres utilisateurs"
        footer={
          <>
            <Button variant="ghost" onClick={resetFilters}>
              Réinitialiser
            </Button>
            <Button variant="primary" onClick={() => setFiltersOpen(false)}>
              Appliquer
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 py-2">
          <FormField label="Période d'inscription">
            <Select
              value={signup}
              onChange={(e) => setSignup(e.currentTarget.value as SignupBucket)}
              options={SIGNUP_OPTIONS}
            />
          </FormField>
          <FormField label="Canaux">
            <Select
              value={channel}
              onChange={(e) => setChannel(e.currentTarget.value as ChannelFilter)}
              options={CHANNEL_OPTIONS}
            />
          </FormField>
          <FormField label="Domaines">
            <div className="flex flex-wrap gap-1.5">
              {PROFESSIONAL_DOMAINS.map((d) => {
                const on = domains.includes(d);
                return (
                  <Chip
                    key={d}
                    size="sm"
                    selected={on}
                    onClick={() =>
                      setDomains((prev) => (on ? prev.filter((x) => x !== d) : [...prev, d]))
                    }
                  >
                    {PROFESSIONAL_DOMAIN_LABELS_FR[d]}
                  </Chip>
                );
              })}
            </div>
          </FormField>
        </div>
      </Drawer>
    </AdminPageShell>
  );
}

function ChannelPills({ user }: { user: User }) {
  return (
    <div className="flex items-center gap-1.5">
      <ChannelPill
        on={user.notifications.whatsapp}
        icon={<MessageCircle aria-hidden className="h-3 w-3" />}
        label="WhatsApp"
      />
      <ChannelPill
        on={user.notifications.email}
        icon={<Mail aria-hidden className="h-3 w-3" />}
        label="Email"
      />
    </div>
  );
}

function ChannelPill({ on, icon, label }: { on: boolean; icon: React.ReactNode; label: string }) {
  return (
    <span
      aria-label={`${label} ${on ? 'activé' : 'désactivé'}`}
      title={`${label} ${on ? 'activé' : 'désactivé'}`}
      className={
        'inline-flex h-5 w-5 items-center justify-center rounded-full border ' +
        (on
          ? 'border-primary-200 bg-primary-50 text-primary-600 dark:border-primary-500/30 dark:bg-primary-500/10 dark:text-primary-300'
          : 'border-border bg-surface-muted text-text-tertiary')
      }
    >
      {icon}
    </span>
  );
}

function UserMobileCard({
  user,
  onOpen,
}: {
  user: User;
  onOpen: () => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex flex-1 items-start gap-3 min-w-0" onClick={onOpen}>
        <Avatar name={user.fullName} src={user.avatarUrl} size="md" />
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-text">{user.fullName}</p>
              <p className="truncate text-xs text-text-tertiary">{user.email}</p>
            </div>
            <Badge variant={userStatusVariant(user.status)} size="sm">
              {USER_STATUS_LABELS[user.status]}
            </Badge>
          </div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <span className="text-xs text-text-tertiary">
              {PROFESSIONAL_DOMAIN_LABELS_FR[user.profile.domain]}
            </span>
            <ChannelPills user={user} />
          </div>
        </div>
      </div>
    </div>
  );
}

function UsersSkeleton() {
  return (
    <div className="space-y-3">
      <div className="hidden overflow-hidden rounded-lg border border-border md:block">
        <div className="space-y-px">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="flex items-center gap-3 bg-surface px-4 py-3">
              <Skeleton variant="circle" width={32} height={32} />
              <div className="flex-1 space-y-2">
                <Skeleton width="60%" height={12} />
                <Skeleton width="30%" height={10} />
              </div>
              <Skeleton width={80} height={20} />
            </div>
          ))}
        </div>
      </div>
      <div className="space-y-3 md:hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-border bg-surface p-3">
            <div className="flex items-center gap-3">
              <Skeleton variant="circle" width={40} height={40} />
              <div className="flex-1 space-y-2">
                <Skeleton width="60%" height={14} />
                <Skeleton width="40%" height={10} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

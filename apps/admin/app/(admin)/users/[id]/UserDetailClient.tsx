'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  CalendarDays,
  Clock,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  ShieldOff,
  UserCircle,
  Users as UsersIcon,
  Wallet,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Breadcrumbs,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  EmptyState,
  Modal,
  Pagination,
  Select,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  useToast,
} from '@jobmarket/ui';
import { adminRepo, notificationRepo, userRepo } from '@/lib/repos';
import { adminAuthRepo } from '@/lib/auth';
import type { Notification, User } from '@jobmarket/types';
import { PROFESSIONAL_DOMAIN_LABELS_FR } from '@jobmarket/types';
import { AdminPageShell } from '../../../_lib/admin-shell';
import { formatDate, formatDateTime, relativeFromNow } from '../../../_lib/format';
import {
  FREQUENCY_LABELS,
  USER_STATUS_LABELS,
  userStatusVariant,
} from '../_lib/user-meta';

const NOTIF_PAGE = 10;

type TabKey = 'profil' | 'prefs' | 'notifications';

export function UserDetailClient({ userId }: { userId: string }) {
  const router = useRouter();
  const toast = useToast();

  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabKey>('profil');

  const [notifs, setNotifs] = useState<Notification[] | null>(null);
  const [notifPage, setNotifPage] = useState(1);
  const [notifTotal, setNotifTotal] = useState(0);

  // Identity of the signed-in admin — needed to disable the suspend button
  // when looking at one's own record. The Route Handler also blocks self-target
  // server-side; this is the UX twin.
  const [callerId, setCallerId] = useState<string | null>(null);
  const [statusModal, setStatusModal] = useState<'suspend' | 'reactivate' | null>(null);
  const [statusPending, setStatusPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminAuthRepo
      .currentAdmin()
      .then((a) => !cancelled && setCallerId(a?.id ?? null))
      .catch(() => !cancelled && setCallerId(null));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setUser(undefined);
      setError(null);
      try {
        const u = await userRepo.byId(userId);
        if (cancelled) return;
        setUser(u ?? null);
      } catch (e: unknown) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : 'Impossible de charger ce compte.');
        setUser(null);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (activeTab !== 'notifications' || !user) return;
    let cancelled = false;
    notificationRepo
      .list({ filters: { userId: user.id }, page: notifPage, pageSize: NOTIF_PAGE })
      .then((res) => {
        if (cancelled) return;
        setNotifs(res.items);
        setNotifTotal(res.total);
      })
      .catch(() => {
        if (cancelled) return;
        setNotifs([]);
        setNotifTotal(0);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, user, notifPage]);

  const handleSetRole = async (role: 'user' | 'admin') => {
    if (!user) return;
    try {
      await adminRepo.setRole?.(user.id, role);
      setUser({ ...user, role });
      toast.show({ variant: 'success', title: 'Rôle mis à jour' });
    } catch (e) {
      toast.show({
        variant: 'error',
        title: 'Échec',
        description: e instanceof Error ? e.message : '',
      });
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!user || statusModal === null) return;
    setStatusPending(true);
    try {
      const refreshed =
        statusModal === 'suspend'
          ? await userRepo.suspend(user.id)
          : await userRepo.reactivate(user.id);
      setUser(refreshed);
      toast.show({
        variant: 'success',
        title:
          statusModal === 'suspend'
            ? 'Compte suspendu'
            : 'Compte réactivé',
        description:
          statusModal === 'suspend'
            ? 'La session active a été révoquée.'
            : "L'utilisateur peut de nouveau se connecter.",
      });
      setStatusModal(null);
    } catch (e) {
      toast.show({
        variant: 'error',
        title: 'Action impossible',
        description: e instanceof Error ? e.message : '',
      });
    } finally {
      setStatusPending(false);
    }
  };

  if (user === undefined) {
    return (
      <AdminPageShell>
        <UserDetailSkeleton />
      </AdminPageShell>
    );
  }

  if (user === null) {
    return (
      <AdminPageShell>
        <Card variant="outline" padding="lg">
          <EmptyState
            icon={<UsersIcon />}
            title="Utilisateur introuvable"
            description={error ?? 'Aucun compte ne correspond à cet identifiant.'}
            action={
              <Button
                variant="primary"
                leftIcon={<ArrowLeft className="h-4 w-4" />}
                onClick={() => router.push('/users')}
              >
                Retour aux utilisateurs
              </Button>
            }
          />
        </Card>
      </AdminPageShell>
    );
  }

  return (
    <AdminPageShell>
      <Breadcrumbs
        items={[
          { label: 'Utilisateurs', href: '/users' },
          { label: user.fullName },
        ]}
      />

      <UserHeaderCard
        user={user}
        isSelf={callerId === user.id}
        onBack={() => router.push('/users')}
        onSetRole={handleSetRole}
        onSuspend={() => setStatusModal('suspend')}
        onReactivate={() => setStatusModal('reactivate')}
      />

      <Modal
        open={statusModal !== null}
        onClose={() => {
          if (!statusPending) setStatusModal(null);
        }}
        size="sm"
        title={statusModal === 'suspend' ? 'Suspendre ce compte ?' : 'Réactiver ce compte ?'}
        description={
          statusModal === 'suspend'
            ? "L'utilisateur sera déconnecté immédiatement et ne pourra plus se connecter tant que vous ne l'aurez pas réactivé."
            : "L'utilisateur pourra de nouveau se connecter dès la prochaine tentative."
        }
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setStatusModal(null)}
              disabled={statusPending}
            >
              Annuler
            </Button>
            <Button
              variant={statusModal === 'suspend' ? 'destructive' : 'primary'}
              loading={statusPending}
              onClick={() => {
                void handleConfirmStatusChange();
              }}
            >
              {statusModal === 'suspend' ? 'Suspendre' : 'Réactiver'}
            </Button>
          </>
        }
      >
        <p className="py-1 text-sm text-text-secondary">
          {statusModal === 'suspend'
            ? `Compte cible : ${user.fullName} (${user.email}).`
            : `Compte cible : ${user.fullName}.`}
        </p>
      </Modal>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}>
        <TabsList className="-mx-4 px-4 sm:mx-0 sm:px-0">
          <TabsTrigger value="profil">
            <UserCircle className="h-4 w-4" />
            Profil
          </TabsTrigger>
          <TabsTrigger value="prefs">
            <MessageCircle className="h-4 w-4" />
            Préférences
          </TabsTrigger>
          <TabsTrigger value="notifications">
            <Send className="h-4 w-4" />
            Notifications
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profil" className="mt-1">
          <ProfileTab user={user} />
        </TabsContent>

        <TabsContent value="prefs" className="mt-1">
          <PrefsTab user={user} />
        </TabsContent>

        <TabsContent value="notifications" className="mt-1">
          <NotificationsTab
            notifs={notifs}
            total={notifTotal}
            page={notifPage}
            onPageChange={setNotifPage}
          />
        </TabsContent>
      </Tabs>
    </AdminPageShell>
  );
}

function UserHeaderCard({
  user,
  isSelf,
  onBack,
  onSetRole,
  onSuspend,
  onReactivate,
}: {
  user: User;
  isSelf: boolean;
  onBack: () => void;
  onSetRole: (role: 'user' | 'admin') => void;
  onSuspend: () => void;
  onReactivate: () => void;
}) {
  const currentRole: 'user' | 'admin' = user.role ?? 'user';
  const isSuspended = user.status === 'suspended';
  return (
    <Card variant="elevated" padding="md">
      <div className="flex flex-col gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex w-fit items-center gap-1 text-sm text-text-secondary hover:text-text"
        >
          <ArrowLeft className="h-4 w-4" />
          Utilisateurs
        </button>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="flex items-start gap-4 min-w-0">
            <Avatar name={user.fullName} src={user.avatarUrl} size="xl" />
            <div className="min-w-0 flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-balance text-xl font-semibold tracking-tight text-text sm:text-2xl">
                  {user.fullName}
                </h1>
                <Badge variant={userStatusVariant(user.status)} size="md" dot>
                  {USER_STATUS_LABELS[user.status]}
                </Badge>
                <Badge variant={currentRole === 'admin' ? 'info' : 'neutral'} size="md">
                  {currentRole === 'admin' ? 'Admin' : 'Utilisateur'}
                </Badge>
              </div>
              {user.profile.headline ? (
                <p className="text-sm text-text-secondary">{user.profile.headline}</p>
              ) : null}
              <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-tertiary">
                <div className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" />
                  <dd className="text-text-secondary">{user.email}</dd>
                </div>
                <div className="inline-flex items-center gap-1">
                  <CalendarDays className="h-3.5 w-3.5" />
                  <dd className="text-text-secondary">Inscrit le {formatDate(user.createdAt)}</dd>
                </div>
                {user.lastLoginAt ? (
                  <div className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    <dd className="text-text-secondary">
                      Dernière connexion {relativeFromNow(user.lastLoginAt)}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
            <span className="text-xs font-medium uppercase tracking-wide text-text-tertiary">Rôle</span>
            <Select
              value={currentRole}
              onChange={(e) => onSetRole(e.currentTarget.value as 'user' | 'admin')}
              options={[
                { value: 'user', label: 'Utilisateur' },
                { value: 'admin', label: 'Administrateur' },
              ]}
              size="sm"
              aria-label="Modifier le rôle"
            />
            {currentRole === 'admin' ? (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ShieldOff className="h-4 w-4" />}
                onClick={() => onSetRole('user')}
              >
                Rétrograder utilisateur
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ShieldCheck className="h-4 w-4" />}
                onClick={() => onSetRole('admin')}
              >
                Promouvoir admin
              </Button>
            )}
            {/* Suspend / Reactivate. Disabled when viewing one's own record;
                the Route Handler + RPC also reject self-target, so the disabled
                state is purely UX. */}
            {isSuspended ? (
              <Button
                variant="primary"
                size="sm"
                disabled={isSelf}
                title={isSelf ? 'Vous ne pouvez pas modifier votre propre statut.' : undefined}
                onClick={onReactivate}
              >
                Réactiver le compte
              </Button>
            ) : (
              <Button
                variant="destructive"
                size="sm"
                disabled={isSelf}
                title={isSelf ? 'Vous ne pouvez pas modifier votre propre statut.' : undefined}
                onClick={onSuspend}
              >
                Suspendre le compte
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

function ProfileTab({ user }: { user: User }) {
  return (
    <Card variant="elevated" padding="md">
      <CardHeader>
        <CardTitle>Informations du profil</CardTitle>
      </CardHeader>
      <CardBody>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <ReadOnlyField icon={<UserCircle className="h-4 w-4" />} label="Nom complet" value={user.fullName} />
          <ReadOnlyField icon={<Mail className="h-4 w-4" />} label="Email" value={user.email} />
          <ReadOnlyField
            icon={<Phone className="h-4 w-4" />}
            label="Téléphone (WhatsApp)"
            value={user.profile.phoneE164 ?? '—'}
          />
          <ReadOnlyField
            icon={<MapPin className="h-4 w-4" />}
            label="Localisation souhaitée"
            value={user.profile.desiredLocations.join(', ') || '—'}
          />
          <ReadOnlyField
            icon={<Briefcase className="h-4 w-4" />}
            label="Domaine professionnel"
            value={PROFESSIONAL_DOMAIN_LABELS_FR[user.profile.domain]}
          />
          <ReadOnlyField
            icon={<Globe className="h-4 w-4" />}
            label="Langues préférées"
            value={user.notifications.preferredLanguages.map((l) => l.toUpperCase()).join(', ') || '—'}
          />
          <ReadOnlyField
            icon={<Clock className="h-4 w-4" />}
            label="Expérience"
            value={user.profile.yearsExperience != null ? `${user.profile.yearsExperience} ans` : '—'}
          />
          <ReadOnlyField
            icon={<Wallet className="h-4 w-4" />}
            label="Salaire souhaité"
            value={
              user.profile.desiredSalaryMin
                ? `${user.profile.desiredSalaryMin.toLocaleString('fr-FR')} ${user.profile.desiredSalaryCurrency ?? '€'}`
                : '—'
            }
          />
        </dl>
        {user.profile.bio ? (
          <div className="mt-6 border-t border-border pt-5">
            <dt className="text-xs font-medium uppercase tracking-wide text-text-tertiary">Bio</dt>
            <dd className="mt-2 whitespace-pre-line text-sm text-text">{user.profile.bio}</dd>
          </div>
        ) : null}
        {user.profile.skills.length > 0 ? (
          <div className="mt-6 border-t border-border pt-5">
            <dt className="text-xs font-medium uppercase tracking-wide text-text-tertiary">Compétences</dt>
            <dd className="mt-2 flex flex-wrap gap-1.5">
              {user.profile.skills.map((s) => (
                <Badge key={s} variant="neutral" size="md">
                  {s}
                </Badge>
              ))}
            </dd>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

function ReadOnlyField({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-text-tertiary">
        <span aria-hidden className="text-text-tertiary [&_svg]:h-3.5 [&_svg]:w-3.5">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="text-sm text-text">{value}</dd>
    </div>
  );
}

function PrefsTab({ user }: { user: User }) {
  const prefs = user.notifications;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card variant="elevated" padding="md">
        <CardHeader>
          <CardTitle>Canaux activés</CardTitle>
        </CardHeader>
        <CardBody className="space-y-3">
          <ChannelRow
            icon={<Mail className="h-4 w-4" />}
            label="Email"
            on={prefs.email}
            sub={user.email}
          />
          <ChannelRow
            icon={<MessageCircle className="h-4 w-4" />}
            label="WhatsApp"
            on={prefs.whatsapp}
            sub={user.profile.phoneE164 ?? 'Aucun numéro renseigné'}
          />
        </CardBody>
      </Card>

      <Card variant="elevated" padding="md">
        <CardHeader>
          <CardTitle>Paramètres de réception</CardTitle>
        </CardHeader>
        <CardBody>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <ReadOnlyField
              icon={<Clock className="h-4 w-4" />}
              label="Fréquence"
              value={FREQUENCY_LABELS[prefs.frequency]}
            />
            <ReadOnlyField
              icon={<Globe className="h-4 w-4" />}
              label="Langues"
              value={prefs.preferredLanguages.map((l) => l.toUpperCase()).join(', ') || '—'}
            />
            <ReadOnlyField
              icon={<Clock className="h-4 w-4" />}
              label="Heures calmes (début)"
              value={prefs.quietHoursStart ?? '—'}
            />
            <ReadOnlyField
              icon={<Clock className="h-4 w-4" />}
              label="Heures calmes (fin)"
              value={prefs.quietHoursEnd ?? '—'}
            />
          </dl>
          <div className="mt-6 border-t border-border pt-5">
            <dt className="text-xs font-medium uppercase tracking-wide text-text-tertiary">
              Domaines suivis
            </dt>
            <dd className="mt-2 flex flex-wrap gap-1.5">
              {prefs.domains.length > 0 ? (
                prefs.domains.map((d) => (
                  <Badge key={d} variant="info" size="md">
                    {PROFESSIONAL_DOMAIN_LABELS_FR[d]}
                  </Badge>
                ))
              ) : (
                <span className="text-sm text-text-tertiary">Aucun domaine sélectionné</span>
              )}
            </dd>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function ChannelRow({
  icon,
  label,
  on,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  on: boolean;
  sub: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-surface-muted/40 p-3">
      <div className="flex min-w-0 items-center gap-3">
        <span
          aria-hidden
          className={
            'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full ' +
            (on
              ? 'bg-primary-50 text-primary-600 dark:bg-primary-500/15 dark:text-primary-300'
              : 'bg-surface-muted text-text-tertiary')
          }
        >
          {icon}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-medium text-text">{label}</p>
            <Badge variant={on ? 'success' : 'neutral'} size="sm" dot>
              {on ? 'Activé' : 'Désactivé'}
            </Badge>
          </div>
          <p className="truncate text-xs text-text-tertiary">{sub}</p>
        </div>
      </div>
    </div>
  );
}

function NotificationsTab({
  notifs,
  total,
  page,
  onPageChange,
}: {
  notifs: Notification[] | null;
  total: number;
  page: number;
  onPageChange: (p: number) => void;
}) {
  if (notifs === null) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} height={64} />
        ))}
      </div>
    );
  }
  if (notifs.length === 0) {
    return (
      <Card variant="outline" padding="lg">
        <EmptyState
          icon={<Send />}
          title="Aucune notification envoyée"
          description="Aucun envoi n'a encore été journalisé pour ce compte."
        />
      </Card>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <Card variant="outline" padding="none">
        <ul role="list" className="divide-y divide-border">
          {notifs.map((n) => (
            <li key={n.id} className="flex items-start gap-3 p-3 sm:p-4">
              <span
                aria-hidden
                className={
                  'mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ' +
                  (n.channel === 'whatsapp'
                    ? 'bg-success-50 text-success-700 dark:bg-success-500/15 dark:text-success-300'
                    : 'bg-info-50 text-info-700 dark:bg-info-500/15 dark:text-info-300')
                }
              >
                {n.channel === 'whatsapp' ? (
                  <MessageCircle className="h-4 w-4" />
                ) : (
                  <Mail className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="truncate text-sm font-medium text-text">{n.subject}</p>
                  <span className="shrink-0 text-xs text-text-tertiary tabular-nums">
                    {formatDateTime(n.sentAt ?? n.createdAt)}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-xs text-text-secondary">{n.preview}</p>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <Badge size="sm" variant={notifStatusVariant(n.status)} dot>
                    {NOTIF_STATUS_LABELS[n.status]}
                  </Badge>
                  {n.errorMessage ? (
                    <Tooltip content={n.errorMessage}>
                      <span className="inline-flex items-center gap-1 text-xs text-error-600 dark:text-error-400">
                        <AlertCircle className="h-3 w-3" />
                        Erreur
                      </span>
                    </Tooltip>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>
      {total > NOTIF_PAGE ? (
        <Pagination page={page} pageSize={NOTIF_PAGE} total={total} onPageChange={onPageChange} />
      ) : null}
    </div>
  );
}

const NOTIF_STATUS_LABELS: Record<Notification['status'], string> = {
  queued: 'En file',
  sent: 'Envoyée',
  failed: 'Échec',
  read: 'Lue',
};

function notifStatusVariant(s: Notification['status']): 'neutral' | 'success' | 'error' | 'info' {
  if (s === 'sent') return 'success';
  if (s === 'failed') return 'error';
  if (s === 'read') return 'info';
  return 'neutral';
}

function UserDetailSkeleton() {
  return (
    <>
      <Skeleton width={180} height={14} />
      <Card variant="elevated" padding="md">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <Skeleton variant="circle" width={64} height={64} />
            <div className="flex flex-col gap-2">
              <Skeleton width={220} height={20} />
              <Skeleton width={160} height={12} />
              <Skeleton width={300} height={12} />
            </div>
          </div>
          <Skeleton width={120} height={36} />
        </div>
      </Card>
      <Skeleton height={40} />
      <Skeleton height={240} />
    </>
  );
}

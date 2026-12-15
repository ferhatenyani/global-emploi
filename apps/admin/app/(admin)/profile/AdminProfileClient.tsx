'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Save,
  Shield,
  UserCircle,
  X,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  FormField,
  Input,
  Modal,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from '@jobmarket/ui';
import { userRepo } from '@/lib/repos';
import { adminAuthRepo } from '@/lib/auth';
import { createClient } from '@/lib/supabase/client';
import type { AdminUser } from '@jobmarket/types';
import { AdminPageShell, PageHeader } from '../../_lib/admin-shell';
import { formatDate, relativeFromNow } from '../../_lib/format';
import {
  ADMIN_ROLE_LABELS,
  adminRoleVariant,
} from '../users/_lib/user-meta';

type TabKey = 'info' | 'security';

interface InfoForm {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

function splitName(full: string): { firstName: string; lastName: string } {
  const trimmed = full.trim();
  if (!trimmed) return { firstName: '', lastName: '' };
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return { firstName: parts[0] ?? '', lastName: '' };
  return { firstName: parts[0] ?? '', lastName: parts.slice(1).join(' ') };
}

function buildInfoForm(admin: AdminUser): InfoForm {
  const { firstName, lastName } = splitName(admin.fullName);
  return { firstName, lastName, email: admin.email, phone: '' };
}

// Deep-equal via JSON snapshot (small objects only).
function deepEqual<T>(a: T, b: T): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function AdminProfileClient() {
  const toast = useToast();

  const [admin, setAdmin] = useState<AdminUser | null | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<TabKey>('info');

  // Forms + baselines
  const [info, setInfo] = useState<InfoForm | null>(null);
  const [infoBase, setInfoBase] = useState<InfoForm | null>(null);

  const [saving, setSaving] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => {
    let active = true;
    adminAuthRepo
      .currentAdmin()
      .then((a) => {
        if (!active) return;
        setAdmin(a ?? null);
        if (a) {
          const init = buildInfoForm(a);
          setInfo(init);
          setInfoBase(init);
        }
      })
      .catch(() => active && setAdmin(null));
    return () => {
      active = false;
    };
  }, []);

  const infoDirty = useMemo(
    () => !!info && !!infoBase && !deepEqual(info, infoBase),
    [info, infoBase],
  );

  const dirtyForActiveTab = activeTab === 'info' && infoDirty;

  const resetActive = () => {
    if (activeTab === 'info' && infoBase) setInfo(infoBase);
  };

  const saveActive = async () => {
    if (!admin || !info) return;
    setSaving(true);
    try {
      const fullName = `${info.firstName} ${info.lastName}`.trim();
      await userRepo.update(admin.id, {
        fullName,
        profile: { phoneE164: info.phone || null },
      });
      setInfoBase(info);
      setAdmin({ ...admin, fullName, email: info.email });
      toast.show({ variant: 'success', title: 'Informations enregistrées' });
    } catch (e) {
      toast.show({ variant: 'error', title: 'Échec', description: e instanceof Error ? e.message : '' });
    } finally {
      setSaving(false);
    }
  };

  if (admin === undefined) {
    return (
      <AdminPageShell>
        <ProfileSkeleton />
      </AdminPageShell>
    );
  }

  if (admin === null) {
    return (
      <AdminPageShell>
        <Card variant="outline" padding="lg">
          <EmptyState
            icon={<UserCircle />}
            title="Aucun administrateur connecté"
            description="Reconnectez-vous pour accéder à vos paramètres."
          />
        </Card>
      </AdminPageShell>
    );
  }

  return (
    <AdminPageShell>
      <PageHeader
        eyebrow="Compte"
        title="Mon profil"
        description="Réglages personnels, sécurité du compte et préférences de la console d'administration."
      />

      <Card variant="elevated" padding="md">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <Avatar name={admin.fullName} src={admin.avatarUrl} size="xl" />
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-semibold tracking-tight text-text sm:text-2xl">
                  {admin.fullName}
                </h2>
                <Badge variant={adminRoleVariant(admin.role)} size="md" dot>
                  {ADMIN_ROLE_LABELS[admin.role]}
                </Badge>
              </div>
              <p className="text-sm text-text-secondary">{admin.email}</p>
              <dl className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-tertiary">
                <div>
                  Compte créé le <span className="text-text-secondary">{formatDate(admin.createdAt)}</span>
                </div>
                {admin.lastLoginAt ? (
                  <div>
                    Dernière connexion{' '}
                    <span className="text-text-secondary">{relativeFromNow(admin.lastLoginAt)}</span>
                  </div>
                ) : null}
              </dl>
            </div>
          </div>
        </div>
      </Card>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}>
        <TabsList className="-mx-4 px-4 sm:mx-0 sm:px-0">
          <TabsTrigger value="info">
            <UserCircle className="h-4 w-4" />
            Informations
          </TabsTrigger>
          <TabsTrigger value="security">
            <Shield className="h-4 w-4" />
            Sécurité
          </TabsTrigger>
        </TabsList>

        <TabsContent value="info" className="mt-1">
          <InfoTab info={info} setInfo={setInfo} />
        </TabsContent>

        <TabsContent value="security" className="mt-1">
          <SecurityTab onOpenChangePassword={() => setPwOpen(true)} />
        </TabsContent>
      </Tabs>

      {/* Sticky save bar — Apple-style pill, only when dirty */}
      {dirtyForActiveTab ? (
        <div
          role="region"
          aria-label="Modifications non enregistrées"
          className="fixed inset-x-0 bottom-0 z-fixed border-t border-border bg-surface/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 shadow-lg backdrop-blur sm:bottom-4 sm:left-1/2 sm:right-auto sm:w-auto sm:max-w-md sm:-translate-x-1/2 sm:rounded-full sm:border sm:px-4 sm:pb-3 sm:pt-3 sm:shadow-xl"
        >
          <div className="mx-auto flex max-w-3xl items-center gap-3 sm:max-w-none">
            <span aria-hidden className="hidden h-2 w-2 shrink-0 rounded-full bg-warning-500 sm:inline-block" />
            <p className="flex-1 text-sm font-medium text-text">Modifications non enregistrées</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={resetActive}
              disabled={saving}
              leftIcon={<X className="h-4 w-4" />}
            >
              Annuler
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={saving}
              leftIcon={<Save className="h-4 w-4" />}
              onClick={saveActive}
            >
              Enregistrer
            </Button>
          </div>
        </div>
      ) : null}

      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </AdminPageShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Informations tab                                                           */
/* -------------------------------------------------------------------------- */

function InfoTab({
  info,
  setInfo,
}: {
  info: InfoForm | null;
  setInfo: (i: InfoForm) => void;
}) {
  if (!info) return null;
  return (
    <Card variant="elevated" padding="md">
      <CardHeader>
        <CardTitle>Informations personnelles</CardTitle>
      </CardHeader>
      <CardBody>
        <form className="grid grid-cols-1 gap-4 sm:grid-cols-2" onSubmit={(e) => e.preventDefault()}>
          <FormField label="Prénom" required>
            <Input
              value={info.firstName}
              onChange={(e) => setInfo({ ...info, firstName: e.currentTarget.value })}
              autoComplete="given-name"
            />
          </FormField>
          <FormField label="Nom" required>
            <Input
              value={info.lastName}
              onChange={(e) => setInfo({ ...info, lastName: e.currentTarget.value })}
              autoComplete="family-name"
            />
          </FormField>
          <FormField label="Email" required className="sm:col-span-2">
            <Input
              type="email"
              value={info.email}
              onChange={(e) => setInfo({ ...info, email: e.currentTarget.value })}
              autoComplete="email"
              leftAddon={<Mail aria-hidden />}
            />
          </FormField>
          <FormField label="Téléphone" description="Optionnel — pour les alertes urgentes" className="sm:col-span-2">
            <Input
              type="tel"
              value={info.phone}
              onChange={(e) => setInfo({ ...info, phone: e.currentTarget.value })}
              autoComplete="tel"
              placeholder="+213…"
            />
          </FormField>
        </form>
      </CardBody>
    </Card>
  );
}

/* -------------------------------------------------------------------------- */
/* Sécurité tab                                                               */
/* -------------------------------------------------------------------------- */

function SecurityTab({ onOpenChangePassword }: { onOpenChangePassword: () => void }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <Card variant="elevated" padding="md">
        <CardHeader>
          <CardTitle>Mot de passe</CardTitle>
          <CardDescription>
            Choisissez un mot de passe fort, unique à cet espace administrateur.
          </CardDescription>
        </CardHeader>
        <CardBody>
          <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-border/60 bg-surface-muted/40 p-3 sm:flex-row sm:items-center">
            <div className="min-w-0">
              <p className="text-sm font-medium text-text">Mettre à jour le mot de passe</p>
              <p className="text-xs text-text-tertiary">
                Au moins 8 caractères avec un mélange de majuscules, chiffres et symboles.
              </p>
            </div>
            <Button
              variant="primary"
              leftIcon={<KeyRound className="h-4 w-4" />}
              onClick={onOpenChangePassword}
            >
              Changer
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const strength = useMemo(() => passwordStrength(next), [next]);
  const mismatch = confirm.length > 0 && confirm !== next;
  const ok = current.length >= 4 && strength.score >= 2 && !mismatch && next.length >= 8;

  const reset = () => {
    setCurrent('');
    setNext('');
    setConfirm('');
    setShow(false);
  };

  const submit = async () => {
    if (!ok) return;
    setSubmitting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) throw new Error(error.message);
      toast.show({
        variant: 'success',
        title: 'Mot de passe modifié',
        description: 'Vos prochaines connexions utiliseront ce nouveau mot de passe.',
      });
      reset();
      onClose();
    } catch (e) {
      toast.show({
        variant: 'error',
        title: 'Échec',
        description: e instanceof Error ? e.message : '',
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!submitting) {
          reset();
          onClose();
        }
      }}
      title="Changer le mot de passe"
      description="Choisissez un mot de passe fort que vous n'utilisez nulle part ailleurs."
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Annuler
          </Button>
          <Button variant="primary" disabled={!ok} loading={submitting} onClick={submit}>
            Mettre à jour
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <FormField label="Mot de passe actuel" required>
          <Input
            type={show ? 'text' : 'password'}
            value={current}
            onChange={(e) => setCurrent(e.currentTarget.value)}
            autoComplete="current-password"
          />
        </FormField>
        <FormField
          label="Nouveau mot de passe"
          required
          description="Au moins 8 caractères. Mélange de majuscules, chiffres et symboles recommandé."
        >
          <Input
            type={show ? 'text' : 'password'}
            value={next}
            onChange={(e) => setNext(e.currentTarget.value)}
            autoComplete="new-password"
            rightAddon={
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                className="pointer-events-auto inline-flex h-6 w-6 items-center justify-center rounded-full text-text-tertiary hover:bg-surface-muted hover:text-text"
              >
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            }
          />
        </FormField>
        {next.length > 0 ? <PasswordStrengthBar score={strength.score} label={strength.label} /> : null}
        <FormField
          label="Confirmer le nouveau mot de passe"
          required
          error={mismatch ? 'Les mots de passe ne correspondent pas.' : undefined}
        >
          <Input
            type={show ? 'text' : 'password'}
            value={confirm}
            onChange={(e) => setConfirm(e.currentTarget.value)}
            autoComplete="new-password"
          />
        </FormField>
      </form>
    </Modal>
  );
}

function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3 | 4; label: string } {
  if (!pw) return { score: 0, label: 'Aucun' };
  let score = 0;
  if (pw.length >= 8) score++;
  if (pw.length >= 12) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  const s = Math.min(4, score) as 0 | 1 | 2 | 3 | 4;
  const labels = ['Aucun', 'Faible', 'Moyen', 'Fort', 'Excellent'];
  return { score: s, label: labels[s] ?? 'Aucun' };
}

function PasswordStrengthBar({ score, label }: { score: 0 | 1 | 2 | 3 | 4; label: string }) {
  const colors = ['bg-surface-muted', 'bg-error-500', 'bg-warning-500', 'bg-success-500', 'bg-success-600'];
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((i) => (
          <span
            key={i}
            className={
              'h-1.5 flex-1 rounded-full transition-colors ' +
              (i <= score ? colors[score] : 'bg-surface-muted')
            }
          />
        ))}
      </div>
      <p className="text-xs text-text-tertiary">
        Robustesse : <span className="font-medium text-text">{label}</span>
      </p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Skeleton                                                                   */
/* -------------------------------------------------------------------------- */

function ProfileSkeleton() {
  return (
    <>
      <Skeleton width={240} height={28} />
      <Card variant="elevated" padding="md">
        <div className="flex items-start gap-4">
          <Skeleton variant="circle" width={64} height={64} />
          <div className="flex flex-col gap-2">
            <Skeleton width={220} height={20} />
            <Skeleton width={160} height={12} />
          </div>
        </div>
      </Card>
      <Skeleton height={40} />
      <Skeleton height={300} />
    </>
  );
}

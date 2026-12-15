'use client';

import { AlertTriangle, Mail, MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Chip,
  FormField,
  Input,
  Modal,
  Select,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useToast,
} from '@jobmarket/ui';
import { userRepo } from '@/lib/repos';
import { authRepo } from '@/lib/auth';
import { useCurrentUser, useRefreshCurrentUser } from '@/lib/hooks/useCurrentUser';
import type { ProfessionalDomain, User } from '@jobmarket/types';
import { PROFESSIONAL_DOMAINS } from '@jobmarket/types';
import { CITY_OPTIONS } from '../_lib/profile-constants';
import { useDirtyState, useUnsavedChangesWarning } from '../_lib/use-dirty-state';
import { StickySaveBar } from '../_components/sticky-save-bar';
import { PasswordInput } from '../../_components/password-input';

const SUPPORT_EMAIL = 'support@jobmarket.example';

interface ProfileForm {
  fullName: string;
  cities: string[];
  domain: ProfessionalDomain;
}

type TabValue = 'profile' | 'account';
const TAB_VALUES: TabValue[] = ['profile', 'account'];

export default function ProfilePage() {
  const toast = useToast();
  const t = useTranslations('account.profile');
  const tWarn = useTranslations('account.stickySaveBar');
  const tDomains = useTranslations('account.profileFields.domains');
  const { data: user } = useCurrentUser();
  const refreshCurrentUser = useRefreshCurrentUser();
  const [activeTab, setActiveTab] = useState<TabValue>('profile');

  const [profile, setProfile] = useState<ProfileForm | null>(null);
  const [profileBase, setProfileBase] = useState<ProfileForm | null>(null);

  const [saving, setSaving] = useState(false);

  // Seed the form once when the cached User lands. We deliberately re-seed only
  // when the user *id* changes (login/logout) — not on every SWR revalidate —
  // so background refetches don't reset the form mid-edit.
  useEffect(() => {
    if (!user) return;
    void Promise.resolve().then(() => {
      const initial: ProfileForm = {
        fullName: user.fullName,
        cities: [...user.profile.desiredLocations],
        domain: user.profile.domain,
      };
      setProfile(initial);
      setProfileBase(initial);
    });
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const profileDirty = useDirtyState(profile, profileBase);
  useUnsavedChangesWarning(profileDirty, tWarn('unsavedChangesWarning'));

  const saveProfile = async () => {
    if (!profile || !user) return;
    setSaving(true);
    try {
      await userRepo.update(user.id, {
        fullName: profile.fullName,
        profile: {
          domain: profile.domain,
          desiredLocations: profile.cities.filter((c) => c !== 'Télétravail' && c !== 'Autre'),
        },
      });
      setProfileBase(profile);
      // Pull the canonical User shape back into SWR so the sidebar / other
      // tabs reflect the new full name + domain immediately.
      void refreshCurrentUser();
      toast.show({
        variant: 'success',
        title: t('save.successTitle'),
        description: t('save.successDescription'),
      });
    } catch (err) {
      toast.show({
        variant: 'error',
        title: t('save.errorTitle'),
        description: err instanceof Error ? err.message : t('save.errorFallback'),
      });
    } finally {
      setSaving(false);
    }
  };

  const resetProfile = () => setProfile(profileBase);

  if (!user || !profile) {
    return <ProfileSkeleton />;
  }

  const domainLabel = tDomains(`${user.profile.domain}.label`);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-32 pt-6 sm:px-6 sm:pb-16 sm:pt-10">
      {/* Header */}
      <ProfileHeader user={user} domainLabel={domainLabel} />

      <div className="mt-6">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabValue)}>
          <TabsList className="-mx-4 px-4 sm:mx-0 sm:px-0">
            {TAB_VALUES.map((value) => (
              <TabsTrigger key={value} value={value}>
                {t(`tabs.${value}`)}
              </TabsTrigger>
            ))}
          </TabsList>

          <TabsContent value="profile" className="mt-2">
            <ProfileTab profile={profile} setProfile={setProfile} user={user} />
          </TabsContent>

          <TabsContent value="account" className="mt-2">
            <AccountTab />
          </TabsContent>
        </Tabs>
      </div>

      {/* Sticky save bar — only shows on the Profil tab when dirty (Compte has its own modal flow). */}
      <StickySaveBar
        visible={activeTab === 'profile' && profileDirty}
        onSave={saveProfile}
        onCancel={resetProfile}
        saving={saving}
      />
    </div>
  );
}

// --- Header -----------------------------------------------------------------

function ProfileHeader({ user, domainLabel }: { user: User; domainLabel: string }) {
  const t = useTranslations('account.profile');
  const tCities = useTranslations('account.profileFields.cities');
  const firstCity = user.profile.desiredLocations[0];
  return (
    <header className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
      <Avatar name={user.fullName} src={user.avatarUrl} size="xl" />

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="truncate text-2xl font-semibold tracking-tight text-text sm:text-3xl">
            {user.fullName}
          </h1>
          {user.status === 'active' ? (
            <Badge variant="success" size="sm" dot>
              {t('header.activeBadge')}
            </Badge>
          ) : null}
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <Mail aria-hidden className="h-3.5 w-3.5" /> {user.email}
          </span>
          {firstCity ? (
            <span className="inline-flex items-center gap-1.5">
              <MapPin aria-hidden className="h-3.5 w-3.5" />
              {translateCityFallback(tCities, firstCity)}
            </span>
          ) : null}
          <span className="hidden text-text-tertiary sm:inline">·</span>
          <span>{domainLabel}</span>
        </p>
      </div>
    </header>
  );
}

/**
 * Safely look up a city translation, falling back to the raw canonical string
 * for any city not yet in the dictionary (e.g. a value entered before the list
 * was extended).
 */
function translateCityFallback(t: ReturnType<typeof useTranslations>, city: string): string {
  const hasKey = (t as unknown as { has?: (k: string) => boolean }).has;
  if (typeof hasKey === 'function' && !hasKey.call(t, city)) return city;
  try {
    return t(city);
  } catch {
    return city;
  }
}

// --- Tab content ------------------------------------------------------------

function ProfileTab({
  profile,
  setProfile,
  user,
}: {
  profile: ProfileForm;
  setProfile: React.Dispatch<React.SetStateAction<ProfileForm | null>>;
  user: User;
}) {
  const t = useTranslations('account.profile');
  const tDomains = useTranslations('account.profileFields.domains');
  const tCities = useTranslations('account.profileFields.cities');
  const [firstName, ...rest] = profile.fullName.split(' ');
  const lastName = rest.join(' ');

  const updateName = (next: { first?: string; last?: string }) => {
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            fullName: `${next.first ?? firstName ?? ''} ${next.last ?? lastName ?? ''}`.trim(),
          }
        : prev,
    );
  };

  const toggleCity = (c: string) =>
    setProfile((p) =>
      p
        ? {
            ...p,
            cities: p.cities.includes(c) ? p.cities.filter((x) => x !== c) : [...p.cities, c],
          }
        : p,
    );

  return (
    <div className="mt-3 flex flex-col gap-4">
      <Card variant="elevated" padding="lg">
        <CardHeader>
          <div>
            <CardTitle>{t('personal.title')}</CardTitle>
            <CardDescription>{t('personal.description')}</CardDescription>
          </div>
        </CardHeader>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label={t('personal.firstName')}>
            <Input
              value={firstName ?? ''}
              autoComplete="given-name"
              onChange={(e) => updateName({ first: e.target.value })}
            />
          </FormField>
          <FormField label={t('personal.lastName')}>
            <Input
              value={lastName ?? ''}
              autoComplete="family-name"
              onChange={(e) => updateName({ last: e.target.value })}
            />
          </FormField>
          <FormField label={t('personal.email')} className="sm:col-span-2">
            <Input value={user.email} readOnly type="email" />
            <p className="mt-1.5 text-xs text-text-tertiary">
              {t.rich('personal.emailHelp', {
                a: (chunks) => (
                  <a
                    href={`mailto:${SUPPORT_EMAIL}`}
                    className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
                  >
                    {chunks}
                  </a>
                ),
              })}
            </p>
          </FormField>
        </div>
      </Card>

      <Card variant="elevated" padding="lg">
        <CardHeader>
          <div>
            <CardTitle>{t('domain.title')}</CardTitle>
            <CardDescription>{t('domain.description')}</CardDescription>
          </div>
        </CardHeader>
        <FormField label={t('domain.fieldLabel')}>
          <Select
            value={profile.domain}
            onValueChange={(v) =>
              setProfile((p) => (p ? { ...p, domain: v as ProfessionalDomain } : p))
            }
            options={PROFESSIONAL_DOMAINS.map((d) => ({
              value: d,
              label: tDomains(`${d}.label`),
            }))}
          />
        </FormField>
      </Card>

      <Card variant="elevated" padding="lg">
        <CardHeader>
          <div>
            <CardTitle>{t('locations.title')}</CardTitle>
            <CardDescription>{t('locations.description')}</CardDescription>
          </div>
        </CardHeader>
        <div className="flex flex-wrap gap-1.5">
          {CITY_OPTIONS.map((c) => (
            <Chip key={c} selected={profile.cities.includes(c)} onClick={() => toggleCity(c)}>
              {tCities(c)}
            </Chip>
          ))}
        </div>
      </Card>
    </div>
  );
}

function AccountTab() {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations('account.profile');
  const tActions = useTranslations('common.actions');
  const [pwOpen, setPwOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNext, setPwNext] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  const [delOpen, setDelOpen] = useState(false);
  const [delConfirmText, setDelConfirmText] = useState('');
  const [delSaving, setDelSaving] = useState(false);
  const [delError, setDelError] = useState<string | null>(null);

  const confirmKeyword = t('deleteModal.confirmKeyword');

  const closeDelModal = () => {
    if (delSaving) return;
    setDelOpen(false);
    setDelConfirmText('');
    setDelError(null);
  };

  const submitDeleteAccount = async () => {
    setDelError(null);
    if (delConfirmText !== confirmKeyword) {
      setDelError(t('deleteModal.errorConfirmRequired'));
      return;
    }
    setDelSaving(true);
    try {
      // L5 — single-leg deletion. The /api/account/delete handler wipes
      // auth.users via the service-role key; ON DELETE CASCADE on profiles.id
      // (migration 0002) clears profiles + saved_jobs + notifications in one
      // transaction. Calling delete_my_account() ahead of this was the old
      // two-leg pattern; if step 2 failed it left auth.users orphaned while
      // the trigger would recreate a fresh empty profile on next login.
      const res = await fetch('/api/account/delete', { method: 'POST' });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? t('deleteModal.genericFailure'));
      }

      await authRepo.logout();
      toast.show({
        variant: 'success',
        title: t('deleteModal.successTitle'),
        description: t('deleteModal.successDescription'),
      });
      router.replace('/');
    } catch (err) {
      setDelError(err instanceof Error ? err.message : t('deleteModal.errorFallback'));
    } finally {
      setDelSaving(false);
    }
  };

  const resetPwForm = () => {
    setPwCurrent('');
    setPwNext('');
    setPwConfirm('');
    setPwError(null);
  };

  const closePwModal = () => {
    if (pwSaving) return;
    setPwOpen(false);
    resetPwForm();
  };

  const pwValid =
    pwCurrent.length > 0 && pwNext.length >= 8 && pwNext === pwConfirm;

  const submitPasswordChange = async () => {
    setPwError(null);
    if (pwNext.length < 8) {
      setPwError(t('passwordModal.errorMinLength'));
      return;
    }
    if (pwNext !== pwConfirm) {
      setPwError(t('passwordModal.errorMismatch'));
      return;
    }
    setPwSaving(true);
    try {
      await authRepo.updatePassword(pwCurrent, pwNext);
      setPwOpen(false);
      resetPwForm();
      toast.show({
        variant: 'success',
        title: t('passwordModal.successTitle'),
        description: t('passwordModal.successDescription'),
      });
    } catch (err) {
      setPwError(err instanceof Error ? err.message : t('passwordModal.errorFallback'));
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="mt-3 flex flex-col gap-4">
      <Card variant="elevated" padding="lg">
        <CardHeader>
          <div>
            <CardTitle>{t('security.title')}</CardTitle>
            <CardDescription>{t('security.description')}</CardDescription>
          </div>
        </CardHeader>
        <Button variant="secondary" size="md" onClick={() => setPwOpen(true)}>
          {t('security.changePassword')}
        </Button>
      </Card>

      <Modal
        open={pwOpen}
        onClose={closePwModal}
        closeLabel={tActions('close')}
        title={t('passwordModal.title')}
        description={t('passwordModal.description')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={closePwModal} disabled={pwSaving}>
              {t('passwordModal.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={submitPasswordChange}
              disabled={!pwValid || pwSaving}
              loading={pwSaving}
            >
              {t('passwordModal.submit')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 pt-2">
          <FormField label={t('passwordModal.currentLabel')}>
            <PasswordInput
              value={pwCurrent}
              onChange={(e) => setPwCurrent(e.target.value)}
              autoComplete="current-password"
              autoFocus
            />
          </FormField>
          <FormField
            label={t('passwordModal.newLabel')}
            description={t('passwordModal.newHelp')}
          >
            <PasswordInput
              value={pwNext}
              onChange={(e) => setPwNext(e.target.value)}
              autoComplete="new-password"
            />
          </FormField>
          <FormField label={t('passwordModal.confirmLabel')}>
            <PasswordInput
              value={pwConfirm}
              onChange={(e) => setPwConfirm(e.target.value)}
              autoComplete="new-password"
              invalid={pwConfirm.length > 0 && pwConfirm !== pwNext}
            />
          </FormField>
          {pwError ? (
            <p className="rounded-md bg-error-50 px-3 py-2 text-sm text-error-700 dark:bg-error-500/10 dark:text-error-300">
              {pwError}
            </p>
          ) : null}
        </div>
      </Modal>

      <Card
        variant="elevated"
        padding="lg"
        className="border-error-200/80 bg-error-50/30 dark:border-error-500/30 dark:bg-error-500/5"
      >
        <CardHeader>
          <div>
            <CardTitle>{t('dangerZone.title')}</CardTitle>
            <CardDescription>{t('dangerZone.description')}</CardDescription>
          </div>
        </CardHeader>
        <Button
          variant="secondary"
          size="md"
          onClick={() => setDelOpen(true)}
          className="border-error-300 text-error-700 hover:bg-error-50 dark:border-error-500/40 dark:text-error-300 dark:hover:bg-error-500/10"
          leftIcon={<AlertTriangle aria-hidden className="h-4 w-4" />}
        >
          {t('dangerZone.deleteAccount')}
        </Button>
      </Card>

      <Modal
        open={delOpen}
        onClose={closeDelModal}
        closeLabel={tActions('close')}
        title={t('deleteModal.title')}
        description={t('deleteModal.description')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={closeDelModal} disabled={delSaving}>
              {t('deleteModal.cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={submitDeleteAccount}
              disabled={delConfirmText !== confirmKeyword || delSaving}
              loading={delSaving}
              className="bg-error-600 hover:bg-error-700 focus-visible:ring-error-500/30"
            >
              {t('deleteModal.submit')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4 pt-2">
          <FormField label={t('deleteModal.confirmLabel')}>
            <Input
              value={delConfirmText}
              onChange={(e) => setDelConfirmText(e.target.value)}
              placeholder={t('deleteModal.confirmPlaceholder')}
              autoFocus
            />
          </FormField>
          {delError ? (
            <p className="rounded-md bg-error-50 px-3 py-2 text-sm text-error-700 dark:bg-error-500/10 dark:text-error-300">
              {delError}
            </p>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

// --- Loading skeleton -------------------------------------------------------

function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <div className="flex items-center gap-4">
        <Skeleton variant="circle" width={96} height={96} />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton width="60%" height={28} />
          <Skeleton width="80%" height={16} />
        </div>
      </div>
      <div className="mt-8 flex gap-3">
        {Array.from({ length: 2 }).map((_, i) => (
          <Skeleton key={i} width={92} height={24} />
        ))}
      </div>
      <div className="mt-6 flex flex-col gap-3">
        <Skeleton variant="card" height={220} />
        <Skeleton variant="card" height={180} />
      </div>
    </div>
  );
}

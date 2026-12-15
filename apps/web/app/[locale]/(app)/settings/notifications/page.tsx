'use client';

import { ChevronRight, Mail } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  Badge,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Skeleton,
  Switch,
  useToast,
} from '@jobmarket/ui';
import { userRepo } from '@/lib/repos';
import type { User } from '@jobmarket/types';
import { useDirtyState, useUnsavedChangesWarning } from '../../_lib/use-dirty-state';
import { StickySaveBar } from '../../_components/sticky-save-bar';

interface PrefsState {
  emailEnabled: boolean;
  email: string;
}

function userToPrefs(u: User): PrefsState {
  return {
    emailEnabled: u.notifications.email,
    email: u.email,
  };
}

export default function NotificationSettingsPage() {
  const toast = useToast();
  const t = useTranslations('account.settings.notifications');
  const tWarn = useTranslations('account.stickySaveBar');
  const [user, setUser] = useState<User | null>(null);
  const [state, setState] = useState<PrefsState | null>(null);
  const [baseline, setBaseline] = useState<PrefsState | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    userRepo.currentUser().then((u) => {
      if (cancelled) return;
      const initial = userToPrefs(u);
      setUser(u);
      setState(initial);
      setBaseline(initial);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const dirty = useDirtyState(state, baseline);
  useUnsavedChangesWarning(dirty, tWarn('unsavedChangesWarning'));

  const summary = useMemo(() => {
    if (!state) return '';
    if (!state.emailEnabled) return t('summaryNone');
    return t('summaryEmail');
  }, [state, t]);

  const handleSave = async () => {
    if (!state || !user) return;
    setSaving(true);
    try {
      await userRepo.update(user.id, {
        notifications: {
          email: state.emailEnabled,
        },
      });
      setBaseline(state);
      toast.show({
        variant: 'success',
        title: t('savedToastTitle'),
        description: summary,
      });
    } catch (err) {
      toast.show({
        variant: 'error',
        title: t('saveErrorTitle'),
        description: err instanceof Error ? err.message : '',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (baseline) setState(baseline);
  };

  if (!state || !user) return <SettingsSkeleton />;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-32 pt-6 sm:px-6 sm:pb-16 sm:pt-10">
      {/* Page header */}
      <header className="mb-5 flex flex-col gap-1">
        <p className="text-xs font-medium uppercase tracking-wider text-text-tertiary">{t('eyebrow')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-text sm:text-3xl">{t('title')}</h1>
          {state.emailEnabled ? (
            <Badge variant="primary" size="md" dot>
              {t('badgeActive')}
            </Badge>
          ) : (
            <Badge variant="warning" size="md" dot>
              {t('badgeInactive')}
            </Badge>
          )}
        </div>
        <p className="text-sm text-text-secondary">{summary}</p>
      </header>

      <div className="flex flex-col gap-4">
        {/* Email is the only channel the notification worker currently sends.
            WhatsApp is on the roadmap but unimplemented — see ARCHITECTURE.md §9. */}
        <Card variant="elevated" padding="lg">
          <CardHeader>
            <div>
              <CardTitle>{t('channelCardTitle')}</CardTitle>
              <CardDescription>{t('channelCardDescription')}</CardDescription>
            </div>
          </CardHeader>
          <div className="flex items-start gap-3">
            <span
              className={[
                'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg',
                state.emailEnabled
                  ? 'bg-primary-500 text-white'
                  : 'bg-surface-muted text-text-secondary',
              ].join(' ')}
            >
              <Mail aria-hidden className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-text">{t('emailLabel')}</p>
                  <p className="break-all text-xs text-text-tertiary">{user.email}</p>
                </div>
                <Switch
                  checked={state.emailEnabled}
                  onChange={(e) => setState((p) => (p ? { ...p, emailEnabled: e.target.checked } : p))}
                  aria-label={t('toggleEmailAriaLabel')}
                />
              </div>
              <a
                href="mailto:support@jobmarket.example"
                className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
              >
                {t('changeEmail')}
                <ChevronRight aria-hidden className="h-3 w-3 rtl:-scale-x-100" />
              </a>
            </div>
          </div>
        </Card>
      </div>

      {/* Sticky save bar — Apple style, only when dirty */}
      <StickySaveBar
        visible={dirty}
        onSave={handleSave}
        onCancel={handleReset}
        saving={saving}
      />
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <Skeleton width={140} height={16} />
      <Skeleton width="60%" height={32} className="mt-2" />
      <Skeleton width="80%" height={18} className="mt-1.5" />
      <div className="mt-6 flex flex-col gap-4">
        <Skeleton variant="card" height={200} />
      </div>
    </div>
  );
}

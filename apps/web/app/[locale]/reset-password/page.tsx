'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, FormField, Spinner, useToast } from '@jobmarket/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';
import { AuthShell } from '../_components/auth-shell';
import { LinkButton } from '../_components/link-button';
import { PasswordInput } from '../_components/password-input';
import { PasswordStrength, evaluatePassword } from '../_components/password-strength';

type State = 'form' | 'success';
type SessionStatus = 'checking' | 'ready' | 'invalid';

type FieldErrors = Partial<Record<'password' | 'confirm', string>>;

function InvalidLinkView() {
  const t = useTranslations('auth.resetPassword.invalid');
  return (
    <AuthShell
      heading={t('heading')}
      subheading={t('subheading')}
    >
      <div className="flex flex-col items-center gap-5 py-2 text-center">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-warning-50 text-warning-600 ring-1 ring-warning-100 dark:bg-warning-500/10 dark:text-warning-300 dark:ring-warning-500/20">
          <AlertTriangle aria-hidden="true" className="h-7 w-7" />
        </span>
        <p className="text-sm leading-relaxed text-text-secondary">
          {t('explanation')}
        </p>
        <div className="flex w-full flex-col gap-2">
          <LinkButton
            href="/forgot-password"
            variant="primary"
            block
            rightIcon={<ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />}
          >
            {t('requestNew')}
          </LinkButton>
          <LinkButton
            href="/login"
            variant="ghost"
            block
            leftIcon={<ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />}
          >
            {t('backToLogin')}
          </LinkButton>
        </div>
      </div>
    </AuthShell>
  );
}

function ResetPasswordForm() {
  const t = useTranslations('auth.resetPassword');
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const code = params.get('code');

  const [sessionStatus, setSessionStatus] = useState<SessionStatus>('checking');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [state, setState] = useState<State>('form');

  // Establish a recovery session from either the PKCE ?code= query (Supabase
  // default), or the legacy #access_token=...&type=recovery hash (implicit).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const hash = typeof window !== 'undefined' ? window.location.hash : '';

      if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (cancelled) return;
        setSessionStatus(error ? 'invalid' : 'ready');
        return;
      }

      if (hash && hash.includes('access_token')) {
        const parsed = new URLSearchParams(hash.replace(/^#/, ''));
        const access_token = parsed.get('access_token');
        const refresh_token = parsed.get('refresh_token');
        if (access_token && refresh_token) {
          const { error } = await supabase.auth.setSession({ access_token, refresh_token });
          if (cancelled) return;
          // Strip the recovery tokens from the URL the moment we've consumed
          // them. They're not sent to the server, but they linger in browser
          // history, screen-shares, and any extension that scrapes the URL
          // bar. replaceState preserves navigation history without the hash.
          if (typeof window !== 'undefined') {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          }
          setSessionStatus(error ? 'invalid' : 'ready');
          return;
        }
      }

      // No code / hash — but a session might already be active (e.g. the user
      // just exchanged the code and reloaded). Treat an existing session as ok.
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      setSessionStatus(data.user ? 'ready' : 'invalid');
    })();
    return () => {
      cancelled = true;
    };
  }, [code]);

  if (sessionStatus === 'checking') {
    return (
      <AuthShell heading={t('heading')} subheading={t('checking')}>
        <div className="flex h-32 items-center justify-center">
          <Spinner size="md" />
        </div>
      </AuthShell>
    );
  }

  if (sessionStatus === 'invalid') {
    return <InvalidLinkView />;
  }

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    if (!password) next.password = t('errors.passwordRequired');
    else if (password.length < 8)
      next.password = t('errors.passwordTooShort');
    if (!confirm) next.confirm = t('errors.confirmRequired');
    else if (confirm !== password) next.confirm = t('errors.confirmMismatch');
    return next;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) {
      const first = Object.keys(v)[0] as keyof FieldErrors;
      const el = document.getElementById(`reset-${first}`);
      el?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw new Error(error.message);
      await supabase.auth.signOut();
      setState('success');
      toast.show({
        variant: 'success',
        title: t('toasts.successTitle'),
        description: t('toasts.successDescription'),
      });
      // Redirect after a short pause so the user sees the success state.
      setTimeout(() => router.push('/login'), 1800);
    } catch (err) {
      toast.show({
        variant: 'error',
        title: t('errors.updateFailedTitle'),
        description: err instanceof Error ? err.message : t('errors.updateFailedFallback'),
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (state === 'success') {
    return (
      <AuthShell
        heading={t('success.heading')}
        subheading={t('success.subheading')}
      >
        <div className="flex flex-col items-center gap-5 py-2 text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success-600 ring-1 ring-success-100 dark:bg-success-500/10 dark:text-success-300 dark:ring-success-500/20">
            <CheckCircle2 aria-hidden="true" className="h-7 w-7" />
          </span>
          <LinkButton
            href="/login"
            variant="primary"
            size="lg"
            block
            rightIcon={<ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />}
          >
            {t('success.goToLogin')}
          </LinkButton>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      heading={t('heading')}
      subheading={t('subheading')}
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField
          label={t('passwordLabel')}
          error={errors.password}
          htmlFor="reset-password"
          required
        >
          <PasswordInput
            id="reset-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => {
              setPassword(e.currentTarget.value);
              if (errors.password) setErrors((p) => ({ ...p, password: undefined }));
              if (errors.confirm && confirm && e.currentTarget.value === confirm) {
                setErrors((p) => ({ ...p, confirm: undefined }));
              }
            }}
            placeholder={t('passwordPlaceholder')}
          />
        </FormField>

        {password ? (
          <div className="-mt-2">
            <PasswordStrength value={password} />
          </div>
        ) : null}

        <FormField
          label={t('confirmLabel')}
          error={errors.confirm}
          htmlFor="reset-confirm"
          required
        >
          <PasswordInput
            id="reset-confirm"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.currentTarget.value);
              if (errors.confirm) setErrors((p) => ({ ...p, confirm: undefined }));
            }}
            placeholder={t('confirmPlaceholder')}
          />
        </FormField>

        <Button
          type="submit"
          size="lg"
          block
          loading={submitting}
          disabled={password.length > 0 && evaluatePassword(password).score < 2}
          rightIcon={!submitting ? <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" /> : undefined}
        >
          {t('submit')}
        </Button>

        <p className="text-center text-xs text-text-tertiary">
          {t('rememberText')}{' '}
          <Link href="/login" className="font-medium text-text-secondary underline-offset-4 hover:underline">
            {t('rememberLink')}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

function ResetFallback() {
  const t = useTranslations('auth.resetPassword');
  return (
    <AuthShell heading={t('heading')} subheading={t('loading')}>
      <div className="flex h-32 items-center justify-center">
        <Spinner size="md" />
      </div>
    </AuthShell>
  );
}

// useSearchParams() requires a Suspense boundary in App Router.
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetFallback />}>
      <ResetPasswordForm />
    </Suspense>
  );
}

'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, FormField, Input, useToast } from '@jobmarket/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { authRepo, EmailNotConfirmedError } from '@/lib/auth';
import { AuthShell } from '../_components/auth-shell';
import { PasswordInput } from '../_components/password-input';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldErrors = Partial<Record<'email' | 'password', string>>;

function LoginForm() {
  const t = useTranslations('auth.login');
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const nextParam = params.get('next');
  // Only honor relative destinations to avoid open-redirect. Reject `//` and
  // `/\` — browsers normalize both to protocol-relative (→ off-origin).
  const nextSafe =
    nextParam &&
    nextParam.startsWith('/') &&
    !nextParam.startsWith('//') &&
    !nextParam.startsWith('/\\')
      ? nextParam
      : null;
  // Set by the middleware when a suspended user is force-signed-out. Plain
  // truthy check — value is always '1' or absent.
  const suspended = params.get('suspended') === '1';
  // Set by the middleware when an unconfirmed session was force-signed-out
  // (e.g. stale cookie or an auto-confirm-off Supabase project).
  const unconfirmed = params.get('unconfirmed') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    if (!email) next.email = t('errors.emailRequired');
    else if (!EMAIL_RE.test(email)) next.email = t('errors.emailInvalid');
    if (!password) next.password = t('errors.passwordRequired');
    return next;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) {
      // Focus the first invalid field for keyboard users.
      const first = Object.keys(v)[0] as keyof FieldErrors;
      const el = document.getElementById(`login-${first}`);
      el?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const user = await authRepo.login({ email, password });
      toast.show({
        variant: 'success',
        title: t('toasts.successTitle'),
        description: t('toasts.successDescription', { firstName: user.fullName.split(' ')[0] ?? user.fullName }),
      });
      router.push(nextSafe ?? '/jobs');
    } catch (err) {
      // Never surface raw Supabase messages for the *credential-failure* path —
      // "user not found" vs "wrong password" would enable email enumeration.
      // The one exception is EmailNotConfirmedError: Supabase only returns
      // that AFTER the password has already been verified, so the attacker
      // already knows the password matches this account — no extra signal is
      // leaked, and surfacing it fixes the misleading "invalid credentials"
      // message users saw when their real problem was an unconfirmed email.
      if (process.env.NODE_ENV !== 'production') {
        console.warn('[login] hidden:', err instanceof Error ? err.message : err);
      }
      if (err instanceof EmailNotConfirmedError) {
        toast.show({
          variant: 'error',
          title: t('toasts.emailNotConfirmedTitle'),
          description: t('toasts.emailNotConfirmedDescription'),
        });
        // Route the user to the resend flow so recovery is one tap away.
        router.push(`/check-email?email=${encodeURIComponent(email)}`);
        return;
      }
      toast.show({
        variant: 'error',
        title: t('toasts.failureTitle'),
        description: t('toasts.failureDescription'),
      });
      setErrors({ password: t('errors.invalidCredentials') });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      heading={t('heading')}
      subheading={t('subheading')}
      footer={
        <>
          {t('footerText')}{' '}
          <Link
            href="/signup"
            className="font-medium text-primary-600 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 dark:text-primary-400"
          >
            {t('footerLink')}
          </Link>
        </>
      }
    >
      {suspended ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-700 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-300"
        >
          {t('suspended')}
        </div>
      ) : null}
      {unconfirmed ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-warning-200 bg-warning-50 px-4 py-3 text-sm text-warning-700 dark:border-warning-500/30 dark:bg-warning-500/10 dark:text-warning-300"
        >
          {t('unconfirmed')}
        </div>
      ) : null}
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField
          label={t('emailLabel')}
          error={errors.email}
          htmlFor="login-email"
        >
          <Input
            id="login-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.currentTarget.value);
              if (errors.email) setErrors((p) => ({ ...p, email: undefined }));
            }}
            placeholder={t('emailPlaceholder')}
            leftAddon={<Mail aria-hidden="true" />}
          />
        </FormField>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2">
            <label htmlFor="login-password" className="text-sm font-medium text-text">
              {t('passwordLabel')}
            </label>
            <Link
              href="/forgot-password"
              className="rounded-sm text-xs font-medium text-primary-600 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 dark:text-primary-400"
            >
              {t('forgotLink')}
            </Link>
          </div>
          <PasswordInput
            id="login-password"
            autoComplete="current-password"
            value={password}
            invalid={!!errors.password}
            aria-describedby={errors.password ? 'login-password-err' : undefined}
            onChange={(e) => {
              setPassword(e.currentTarget.value);
              if (errors.password) setErrors((p) => ({ ...p, password: undefined }));
            }}
            placeholder={t('passwordPlaceholder')}
          />
          {errors.password ? (
            <p id="login-password-err" role="alert" className="text-xs font-medium text-error-600 dark:text-error-400">
              {errors.password}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          block
          loading={submitting}
          rightIcon={!submitting ? <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" /> : undefined}
        >
          {t('submit')}
        </Button>
      </form>
    </AuthShell>
  );
}

function LoginFallback() {
  const t = useTranslations('auth.login');
  return (
    <AuthShell heading={t('heading')} subheading={t('loading')}>
      <div className="h-32" />
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginForm />
    </Suspense>
  );
}

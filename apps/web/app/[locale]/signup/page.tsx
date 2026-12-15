'use client';

import { useState, type FormEvent } from 'react';
import { ArrowRight, Mail, User } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, Checkbox, FormField, Input, useToast } from '@jobmarket/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { authRepo } from '@/lib/auth';
import { AuthShell } from '../_components/auth-shell';
import { PasswordInput } from '../_components/password-input';
import { PasswordStrength, evaluatePassword } from '../_components/password-strength';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type FieldErrors = Partial<
  Record<'fullName' | 'email' | 'password' | 'confirm' | 'terms', string>
>;

export default function SignupPage() {
  const t = useTranslations('auth.signup');
  const router = useRouter();
  const toast = useToast();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  function validate(): FieldErrors {
    const next: FieldErrors = {};
    if (!fullName.trim()) next.fullName = t('errors.fullNameRequired');
    else if (fullName.trim().length < 2)
      next.fullName = t('errors.fullNameTooShort');
    if (!email) next.email = t('errors.emailRequired');
    else if (!EMAIL_RE.test(email)) next.email = t('errors.emailInvalid');
    if (!password) next.password = t('errors.passwordRequired');
    else if (password.length < 8)
      next.password = t('errors.passwordTooShort');
    if (!confirm) next.confirm = t('errors.confirmRequired');
    else if (confirm !== password) next.confirm = t('errors.confirmMismatch');
    if (!terms) next.terms = t('errors.termsRequired');
    return next;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length > 0) {
      const first = Object.keys(v)[0] as keyof FieldErrors;
      const el = document.getElementById(`signup-${first}`);
      el?.focus();
      return;
    }
    setSubmitting(true);
    try {
      await authRepo.signup({ email, password, fullName: fullName.trim() });
      // With email confirmation On, signup creates the user but does not
      // open a session. currentUser() returns null until the email link is clicked.
      const signedIn = await authRepo.currentUser();
      if (signedIn) {
        toast.show({
          variant: 'success',
          title: t('toasts.successTitle'),
          description: t('toasts.successDescription'),
        });
        router.push('/onboarding');
      } else {
        router.push(`/check-email?email=${encodeURIComponent(email)}`);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '';
      // Email-enumeration guard: Supabase returns distinguishable errors for
      // "already registered" vs other failures. Surface ONLY the non-
      // enumerating cases (e.g. weak password, network down) — funnel
      // "already exists" through the same /check-email page so a new vs.
      // existing address looks identical to the attacker. Other errors keep
      // the toast so users with bad inputs aren't sent to wait for an email
      // that never arrives.
      const isEnumeration =
        /already (registered|exists)/i.test(message) ||
        /user.*exists/i.test(message);
      if (isEnumeration) {
        if (process.env.NODE_ENV !== 'production') console.warn('[signup] hidden:', message);
        router.push(`/check-email?email=${encodeURIComponent(email)}`);
        return;
      }
      toast.show({
        variant: 'error',
        title: t('toasts.failureTitle'),
        description: message || t('toasts.failureDescription'),
      });
    } finally {
      setSubmitting(false);
    }
  }

  const strength = evaluatePassword(password);

  return (
    <AuthShell
      heading={t('heading')}
      subheading={t('subheading')}
      footer={
        <>
          {t('footerText')}{' '}
          <Link
            href="/login"
            className="font-medium text-primary-600 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 dark:text-primary-400"
          >
            {t('footerLink')}
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField
          label={t('fullNameLabel')}
          error={errors.fullName}
          htmlFor="signup-fullName"
          required
        >
          <Input
            id="signup-fullName"
            autoComplete="name"
            value={fullName}
            onChange={(e) => {
              setFullName(e.currentTarget.value);
              if (errors.fullName) setErrors((p) => ({ ...p, fullName: undefined }));
            }}
            placeholder={t('fullNamePlaceholder')}
            leftAddon={<User aria-hidden="true" />}
          />
        </FormField>

        <FormField
          label={t('emailLabel')}
          error={errors.email}
          htmlFor="signup-email"
          required
        >
          <Input
            id="signup-email"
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

        <FormField
          label={t('passwordLabel')}
          error={errors.password}
          htmlFor="signup-password"
          required
          description={password ? undefined : t('passwordHint')}
        >
          <PasswordInput
            id="signup-password"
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
          htmlFor="signup-confirm"
          required
        >
          <PasswordInput
            id="signup-confirm"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => {
              setConfirm(e.currentTarget.value);
              if (errors.confirm) setErrors((p) => ({ ...p, confirm: undefined }));
            }}
            placeholder={t('confirmPlaceholder')}
          />
        </FormField>

        <div className="flex flex-col gap-1">
          <div className="flex items-start gap-3 text-sm text-text-secondary">
            <Checkbox
              id="signup-terms"
              checked={terms}
              onChange={(e) => {
                setTerms(e.currentTarget.checked);
                if (errors.terms) setErrors((p) => ({ ...p, terms: undefined }));
              }}
              className="mt-0.5"
              aria-describedby={errors.terms ? 'signup-terms-error' : undefined}
            />
            <label htmlFor="signup-terms" className="cursor-pointer leading-relaxed">
              {t.rich('terms', {
                cgu: (chunks) => (
                  <Link
                    href="/a-propos?tab=cgu"
                    className="font-medium text-text underline-offset-4 hover:underline"
                  >
                    {chunks}
                  </Link>
                ),
                privacy: (chunks) => (
                  <Link
                    href="/a-propos?tab=confidentialite"
                    className="font-medium text-text underline-offset-4 hover:underline"
                  >
                    {chunks}
                  </Link>
                ),
              })}
            </label>
          </div>
          {errors.terms ? (
            <p id="signup-terms-error" role="alert" className="text-xs font-medium text-error-600 dark:text-error-400">
              {errors.terms}
            </p>
          ) : null}
        </div>

        <Button
          type="submit"
          size="lg"
          block
          loading={submitting}
          disabled={password.length > 0 && strength.score < 2}
          rightIcon={!submitting ? <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" /> : undefined}
        >
          {t('submit')}
        </Button>
      </form>
    </AuthShell>
  );
}

'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, FormField, Input, useToast } from '@jobmarket/ui';
import { Link } from '@/i18n/navigation';
import { createClient } from '@/lib/supabase/client';
import { AuthShell } from '../_components/auth-shell';
import { LinkButton } from '../_components/link-button';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Cooldown between resend clicks. Supabase Auth enforces a server-side rate
// limit on resetPasswordForEmail (default 1/minute per address) and returns a
// 429 once tripped; the cooldown is the front-stop so users see a friendly
// countdown instead of an opaque "Email rate limit exceeded" toast.
const RESEND_COOLDOWN_SECONDS = 30;

type State = 'form' | 'sent';

export default function ForgotPasswordPage() {
  const t = useTranslations('auth.forgotPassword');
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [submitting, setSubmitting] = useState(false);
  const [state, setState] = useState<State>('form');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function sendReset(target: string) {
    const supabase = createClient();
    const { error: err } = await supabase.auth.resetPasswordForEmail(target, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    if (err) throw new Error(err.message);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email) {
      setError(t('errors.emailRequired'));
      return;
    }
    if (!EMAIL_RE.test(email)) {
      setError(t('errors.emailInvalid'));
      return;
    }
    setError(undefined);
    setSubmitting(true);
    try {
      await sendReset(email);
      setState('sent');
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('errors.sendFailedFallback');
      toast.show({
        variant: 'error',
        title: t('errors.sendFailedTitle'),
        description: message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function onResend() {
    if (cooldown > 0) return;
    setSubmitting(true);
    try {
      await sendReset(email);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      toast.show({
        variant: 'success',
        title: t('sent.resendToastTitle'),
        description: t('sent.resendToastDescription', { email }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : t('errors.sendFailedFallback');
      toast.show({
        variant: 'error',
        title: t('errors.sendFailedTitle'),
        description: message,
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (state === 'sent') {
    return (
      <AuthShell
        heading={t('sent.heading')}
        subheading={t.rich('sent.subheading', {
          email,
          b: (chunks) => <span className="font-medium text-text">{chunks}</span>,
        })}
      >
        <div className="flex flex-col items-center gap-5 py-2 text-center">
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-success-50 text-success-600 ring-1 ring-success-100 dark:bg-success-500/10 dark:text-success-300 dark:ring-success-500/20">
            <CheckCircle2 aria-hidden="true" className="h-7 w-7" />
          </span>
          <ul className="w-full space-y-2 rounded-xl bg-surface-muted/60 p-4 text-start text-sm text-text-secondary">
            <li className="flex gap-2">
              <span className="font-semibold text-text">1.</span>
              <span>{t('sent.step1')}</span>
            </li>
            <li className="flex gap-2">
              <span className="font-semibold text-text">2.</span>
              <span>{t('sent.step2')}</span>
            </li>
            <li className="flex gap-2">
              <span className="font-semibold text-text">3.</span>
              <span>{t('sent.step3')}</span>
            </li>
          </ul>
          <div className="flex w-full flex-col gap-2">
            <LinkButton
              href="/login"
              variant="primary"
              block
              leftIcon={<ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />}
            >
              {t('sent.backToLogin')}
            </LinkButton>
            <Button
              variant="secondary"
              block
              onClick={onResend}
              loading={submitting}
              disabled={cooldown > 0}
            >
              {cooldown > 0 ? t('sent.resendCooldown', { seconds: cooldown }) : t('sent.resend')}
            </Button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      heading={t('heading')}
      subheading={t('subheading')}
      footer={
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 font-medium text-primary-600 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 dark:text-primary-400"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
          {t('backToLogin')}
        </Link>
      }
    >
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <FormField
          label={t('emailLabel')}
          error={error}
          description={!error ? t('emailDescription') : undefined}
          htmlFor="forgot-email"
        >
          <Input
            id="forgot-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => {
              setEmail(e.currentTarget.value);
              if (error) setError(undefined);
            }}
            placeholder={t('emailPlaceholder')}
            leftAddon={<Mail aria-hidden="true" />}
          />
        </FormField>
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

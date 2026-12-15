'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronRight, ExternalLink, Mail, RefreshCw } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button, useToast } from '@jobmarket/ui';
import { Link, useRouter } from '@/i18n/navigation';
import { AuthShell } from '../_components/auth-shell';
import { authRepo } from '@/lib/auth';
import { createClient } from '@/lib/supabase/client';

const RESEND_COOLDOWN_S = 60;

// Map common email providers to their webmail entry point so the primary
// affordance is one tap, not "go find your inbox app". Unknown providers
// just don't get this button — gracefully degraded.
const WEBMAIL_BY_DOMAIN: Record<string, { label: string; url: string }> = {
  'gmail.com': { label: 'Gmail', url: 'https://mail.google.com' },
  'googlemail.com': { label: 'Gmail', url: 'https://mail.google.com' },
  'outlook.com': { label: 'Outlook', url: 'https://outlook.live.com/mail' },
  'hotmail.com': { label: 'Outlook', url: 'https://outlook.live.com/mail' },
  'hotmail.fr': { label: 'Outlook', url: 'https://outlook.live.com/mail' },
  'live.com': { label: 'Outlook', url: 'https://outlook.live.com/mail' },
  'live.fr': { label: 'Outlook', url: 'https://outlook.live.com/mail' },
  'yahoo.com': { label: 'Yahoo Mail', url: 'https://mail.yahoo.com' },
  'yahoo.fr': { label: 'Yahoo Mail', url: 'https://mail.yahoo.fr' },
  'icloud.com': { label: 'iCloud Mail', url: 'https://www.icloud.com/mail' },
  'me.com': { label: 'iCloud Mail', url: 'https://www.icloud.com/mail' },
  'proton.me': { label: 'Proton Mail', url: 'https://mail.proton.me' },
  'protonmail.com': { label: 'Proton Mail', url: 'https://mail.proton.me' },
};

export default function CheckEmailPage() {
  const t = useTranslations('auth.checkEmail');
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const email = params.get('email') ?? '';

  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [continuing, setContinuing] = useState(false);

  // Countdown tick — clears itself when it hits zero or the component unmounts.
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const webmail = useMemo(() => {
    const domain = email.split('@')[1]?.toLowerCase();
    return domain ? WEBMAIL_BY_DOMAIN[domain] ?? null : null;
  }, [email]);

  async function handleResend() {
    if (!email) {
      toast.show({
        variant: 'error',
        title: t('toasts.missingEmailTitle'),
        description: t('toasts.missingEmailDescription'),
      });
      return;
    }
    setResending(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resend({ type: 'signup', email });
      if (error) throw error;
      toast.show({
        variant: 'success',
        title: t('toasts.resentTitle'),
        description: t('toasts.resentDescription', { email }),
      });
      setCooldown(RESEND_COOLDOWN_S);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('toasts.resendFailedFallback');
      toast.show({
        variant: 'error',
        title: t('toasts.resendFailedTitle'),
        description: message,
      });
    } finally {
      setResending(false);
    }
  }

  async function handleContinue() {
    setContinuing(true);
    try {
      // If the email link has already been clicked (same browser), Supabase
      // has propagated the session to this tab — skip the login form and
      // drop the user straight into the app.
      const user = await authRepo.currentUser();
      router.push(user ? '/jobs' : '/login');
    } finally {
      setContinuing(false);
    }
  }

  const resendDisabled = resending || cooldown > 0 || !email;
  const resendLabel = cooldown > 0 ? t('resendCooldown', { seconds: cooldown }) : t('resend');

  return (
    <AuthShell
      heading={t('heading')}
      subheading={email ? t('subheadingWithEmail') : t('subheadingWithoutEmail')}
      footer={
        <>
          {t('footerText')}{' '}
          <Link
            href="/signup"
            className="font-medium text-primary-600 underline-offset-4 hover:underline dark:text-primary-400"
          >
            {t('footerLink')}
          </Link>
        </>
      }
    >
      <div className="flex flex-col items-center text-center">
        {/* Visual anchor — circular tinted backdrop with the Mail glyph. */}
        <div
          aria-hidden="true"
          className="mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-primary-500/10 ring-1 ring-inset ring-primary-500/15 dark:bg-primary-400/10 dark:ring-primary-400/20"
        >
          <Mail className="h-7 w-7 text-primary-600 dark:text-primary-400" aria-hidden="true" />
        </div>

        <p className="text-sm text-text-secondary">{t('sentTo')}</p>

        {/* Email — boxed for emphasis, breaks cleanly on narrow screens. */}
        <p
          className="mt-2 w-full break-all rounded-xl border border-border bg-surface-muted px-4 py-2.5 text-base font-medium text-text"
          aria-label={t('emailAria', { email })}
        >
          {email || t('emailPlaceholder')}
        </p>

        {/* Instructions — two steps, scannable. Icon + text (never color-only). */}
        <ul className="mt-6 w-full space-y-3 text-start text-sm leading-relaxed text-text-secondary">
          <li className="flex gap-3">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0 text-primary-600 dark:text-primary-400"
            />
            <span>{t('step1')}</span>
          </li>
          <li className="flex gap-3">
            <CheckCircle2
              aria-hidden="true"
              className="mt-0.5 h-5 w-5 shrink-0 text-primary-600 dark:text-primary-400"
            />
            <span>{t('step2')}</span>
          </li>
        </ul>
      </div>

      {/* Primary affordance — open webmail directly when we can detect it. */}
      {webmail ? (
        <Button
          variant="primary"
          size="lg"
          block
          className="mt-7"
          rightIcon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
          onClick={() => window.open(webmail.url, '_blank', 'noopener,noreferrer')}
        >
          {t('openWebmail', { provider: webmail.label })}
        </Button>
      ) : null}

      {/* Secondary affordance — resend with rate-limit-aware cooldown. */}
      <Button
        variant={webmail ? 'secondary' : 'primary'}
        size="lg"
        block
        className={webmail ? 'mt-3' : 'mt-7'}
        loading={resending}
        disabled={resendDisabled}
        leftIcon={!resending ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : undefined}
        onClick={handleResend}
        aria-live="polite"
      >
        {resendLabel}
      </Button>

      {/* Tertiary path — if they've already confirmed in this browser, skip
          the login form and go straight to /jobs; otherwise fall through to /login. */}
      <div className="mt-6 flex items-center justify-center">
        <button
          type="button"
          onClick={handleContinue}
          disabled={continuing}
          className="inline-flex min-h-tap items-center gap-1 rounded-md px-2 text-sm font-medium text-text-secondary transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {t('confirmed')}
          <ChevronRight className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />
        </button>
      </div>
    </AuthShell>
  );
}

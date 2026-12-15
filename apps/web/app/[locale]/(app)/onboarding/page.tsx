'use client';

import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  Check,
  Globe2,
  GraduationCap,
  Laptop2,
  Mail,
  MapPin,
  MessageCircle,
  Paintbrush2,
  Sparkles,
  Stethoscope,
  Truck,
  UserCircle2,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import {
  Badge,
  Button,
  Card,
  Chip,
  FormField,
  Switch,
  useToast,
} from '@jobmarket/ui';
import { userRepo } from '@/lib/repos';
import type { ProfessionalDomain } from '@jobmarket/types';
import {
  CITY_OPTIONS,
  COUNTRY_OPTIONS,
  DOMAIN_CARDS,
  type CountryOption,
} from '../_lib/profile-constants';
import { useHideMobileBottomNav } from '../_lib/layout-chrome';

// Pick an icon per professional domain for the step-1 cards.
const DOMAIN_ICONS: Record<ProfessionalDomain, LucideIcon> = {
  tech: Laptop2,
  design: Paintbrush2,
  marketing: Sparkles,
  sales: Briefcase,
  finance: Building2,
  healthcare: Stethoscope,
  education: GraduationCap,
  logistics: Truck,
  customer_service: MessageCircle,
  hr: Users,
  legal: Wrench,
  other: UserCircle2,
};

interface OnboardingState {
  domain: ProfessionalDomain | null;
  country: CountryOption | null;
  cities: string[];
  emailEnabled: boolean;
}

const TOTAL_STEPS = 4;
type StepKey = 'domain' | 'country' | 'location' | 'notifications';
const STEP_KEYS: StepKey[] = ['domain', 'country', 'location', 'notifications'];

export default function OnboardingPage() {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations('account.onboarding');
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [emailFromUser, setEmailFromUser] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  // Hide the app's mobile bottom nav for the duration of onboarding. Two
  // reasons: (1) the tabs are shortcuts to protected routes the middleware
  // will bounce right back here anyway, so they're dead links; (2) the app
  // nav sits at bottom-0 and would otherwise overlap this page's own sticky
  // Continue/Back footer on phones, cutting off the primary CTA.
  useHideMobileBottomNav(true);

  const [state, setState] = useState<OnboardingState>({
    domain: null,
    country: null,
    cities: [],
    emailEnabled: true,
  });

  // Preload current user so we can pre-fill email + repopulate an in-progress
  // onboarding if the user is coming back after having filled part of it (a
  // domain was picked in a previous session, they refreshed, etc.). If the
  // user is already onboarded and lands here (e.g. via a stale link), send
  // them straight to /jobs — the middleware won't do this for us because
  // /onboarding is allowed regardless of completion state.
  useEffect(() => {
    let cancelled = false;
    userRepo.currentUser().then((u) => {
      if (cancelled) return;
      if (u.onboardingCompletedAt) {
        router.replace('/jobs');
        return;
      }
      setEmailFromUser(u.email);
      setUserId(u.id);
      setState((p) => ({
        ...p,
        // Only overwrite if we haven't already picked in this session.
        country:
          p.country ??
          ((u.profile.country as CountryOption | null) &&
          (COUNTRY_OPTIONS as readonly string[]).includes(u.profile.country ?? '')
            ? (u.profile.country as CountryOption)
            : null),
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  const currentStepKey = STEP_KEYS[step] ?? STEP_KEYS[0]!;
  const progressPct = ((step + 1) / TOTAL_STEPS) * 100;

  const canContinue = useMemo(() => {
    if (step === 0) return state.domain !== null;
    if (step === 1) return state.country !== null;
    if (step === 2) return state.cities.length > 0;
    if (step === 3) return state.emailEnabled;
    return false;
  }, [step, state]);

  const goNext = () => {
    if (!canContinue) return;
    if (step < TOTAL_STEPS - 1) {
      setStep(step + 1);
      // scroll to top for mobile clarity on each step transition
      if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      void submit();
    }
  };

  const goBack = () => {
    if (step === 0) return;
    setStep(step - 1);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submit = async () => {
    if (!state.domain || !state.country || !userId) return;
    setSubmitting(true);
    try {
      await userRepo.update(userId, {
        profile: {
          domain: state.domain,
          country: state.country,
          desiredLocations: state.cities.filter((c) => c !== 'Télétravail' && c !== 'Autre'),
        },
        notifications: {
          email: state.emailEnabled,
        },
        // Server-side sentinel: the real repo coerces this to `now()` on the
        // profiles.onboarding_completed_at column, which the middleware then
        // reads to stop redirecting protected-route requests to /onboarding.
        onboardingCompleted: true,
      });
      toast.show({
        variant: 'success',
        title: t('submit.successTitle'),
        description: t('submit.successDescription'),
      });
      router.push('/jobs');
    } catch (err) {
      toast.show({
        variant: 'error',
        title: t('submit.errorTitle'),
        description: err instanceof Error ? err.message : t('submit.errorFallback'),
      });
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-dvh bg-bg pb-[calc(84px+env(safe-area-inset-bottom,0px))] sm:pb-16">
      {/* Soft brand gradient backdrop (Apple feel: ambient, not loud) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[60vh] bg-gradient-to-b from-primary-50/60 via-bg to-bg dark:from-primary-500/10"
      />

      <div className="mx-auto w-full max-w-[640px] px-4 pt-6 sm:pt-12">
        {/* Wordmark + step indicator (subtle, top-of-page) */}
        <div className="mb-6 flex items-center justify-between">
          <span className="text-sm font-semibold tracking-tight text-text">{t('brand')}</span>
          <Badge variant="primary" size="sm">
            {t('stepBadge', { step: step + 1, total: TOTAL_STEPS })}
          </Badge>
        </div>

        {/* Progress track */}
        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={TOTAL_STEPS}
          aria-valuenow={step + 1}
          aria-label={t('progressAriaLabel', { step: step + 1, total: TOTAL_STEPS })}
          className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"
        >
          <div
            className="h-full rounded-full bg-primary-500 transition-[width] duration-base ease-standard"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Card container. No skip pin — this flow is mandatory after signup;
             the middleware routes protected-route requests back here until
             onboarding_completed_at is set. */}
        <Card
          variant="elevated"
          padding="none"
          className="relative mt-5 overflow-hidden"
          aria-labelledby="onboarding-title"
        >
          <div className="px-5 pb-6 pt-7 sm:px-8 sm:pb-8 sm:pt-9">
            <p className="text-xs font-medium uppercase tracking-wider text-primary-600 dark:text-primary-400">
              {t(`steps.${currentStepKey}.eyebrow`)}
            </p>
            <h1
              id="onboarding-title"
              className="mt-2 text-balance text-2xl font-semibold tracking-tight text-text sm:text-3xl"
            >
              {t(`steps.${currentStepKey}.title`)}
            </h1>
            <p className="mt-1.5 text-sm text-text-secondary sm:text-base">
              {t(`steps.${currentStepKey}.subtitle`)}
            </p>

            <div className="mt-7">
              {step === 0 ? <StepDomain state={state} setState={setState} /> : null}
              {step === 1 ? <StepCountry state={state} setState={setState} /> : null}
              {step === 2 ? <StepLocation state={state} setState={setState} /> : null}
              {step === 3 ? (
                <StepNotifications
                  state={state}
                  setState={setState}
                  emailHint={emailFromUser}
                />
              ) : null}
            </div>
          </div>
        </Card>

        {/* Desktop inline footer (mobile uses a sticky bar — see below) */}
        <div className="mt-5 hidden sm:flex sm:items-center sm:justify-between">
          <Button
            variant="ghost"
            size="lg"
            onClick={goBack}
            disabled={step === 0 || submitting}
            leftIcon={<ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />}
          >
            {t('back')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={goNext}
            disabled={!canContinue || submitting}
            loading={submitting}
            rightIcon={
              step < TOTAL_STEPS - 1 ? (
                <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
              ) : (
                <Check aria-hidden="true" className="h-4 w-4" />
              )
            }
          >
            {step < TOTAL_STEPS - 1 ? t('continue') : t('finish')}
          </Button>
        </div>
      </div>

      {/* Mobile sticky footer — safe-area aware, primary CTA always reachable */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 backdrop-blur sm:hidden"
      >
        <div className="mx-auto flex max-w-[640px] items-center gap-2">
          <Button
            variant="secondary"
            size="lg"
            onClick={goBack}
            disabled={step === 0 || submitting}
            className="flex-1"
            leftIcon={<ArrowLeft aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />}
          >
            {t('back')}
          </Button>
          <Button
            variant="primary"
            size="lg"
            onClick={goNext}
            disabled={!canContinue || submitting}
            loading={submitting}
            className="flex-[1.4]"
            rightIcon={
              step < TOTAL_STEPS - 1 ? (
                <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:-scale-x-100" />
              ) : (
                <Check aria-hidden="true" className="h-4 w-4" />
              )
            }
          >
            {step < TOTAL_STEPS - 1 ? t('continue') : t('finish')}
          </Button>
        </div>
      </div>
    </div>
  );
}

// --- Step components --------------------------------------------------------

interface StepProps {
  state: OnboardingState;
  setState: React.Dispatch<React.SetStateAction<OnboardingState>>;
}

function StepDomain({ state, setState }: StepProps) {
  const t = useTranslations('account.onboarding.steps.domain');
  const tDomains = useTranslations('account.profileFields.domains');
  return (
    <div
      role="radiogroup"
      aria-label={t('radiogroupLabel')}
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3"
    >
      {DOMAIN_CARDS.map((d) => {
        const Icon = DOMAIN_ICONS[d.value];
        const selected = state.domain === d.value;
        return (
          <button
            key={d.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setState((p) => ({ ...p, domain: d.value }))}
            className={[
              'group relative flex h-full flex-col items-start gap-2 rounded-xl border p-3 text-start',
              'transition-[border-color,background-color,box-shadow,transform] duration-fast ease-standard',
              'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30',
              'active:translate-y-px sm:p-4',
              selected
                ? 'border-primary-500 bg-primary-50/70 shadow-xs dark:bg-primary-500/10'
                : 'border-border bg-surface hover:border-border-strong hover:bg-surface-muted',
            ].join(' ')}
          >
            <span
              className={[
                'inline-flex h-9 w-9 items-center justify-center rounded-lg',
                selected
                  ? 'bg-primary-500 text-white'
                  : 'bg-primary-50 text-primary-600 dark:bg-primary-500/15 dark:text-primary-300',
              ].join(' ')}
            >
              <Icon aria-hidden className="h-[18px] w-[18px]" />
            </span>
            <span className="block w-full">
              <span className="block text-sm font-semibold text-text">
                {tDomains(`${d.labelKey}.label`)}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-text-tertiary sm:text-xs">
                {tDomains(`${d.labelKey}.description`)}
              </span>
            </span>
            {selected ? (
              <span
                aria-hidden
                className="absolute end-2 top-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-primary-500 text-white"
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function StepCountry({ state, setState }: StepProps) {
  const t = useTranslations('account.onboarding.steps.country');
  const tCountries = useTranslations('account.profileFields.countries');
  return (
    <FormField
      label={
        <span className="flex items-center gap-1.5">
          <Globe2 aria-hidden className="h-4 w-4 text-text-tertiary" /> {t('countryLabel')}
        </span>
      }
    >
      <div
        role="radiogroup"
        aria-label={t('radiogroupLabel')}
        className="flex flex-wrap gap-1.5"
      >
        {COUNTRY_OPTIONS.map((code) => {
          const selected = state.country === code;
          return (
            <Chip
              key={code}
              size="sm"
              role="radio"
              aria-checked={selected}
              selected={selected}
              onClick={() => setState((p) => ({ ...p, country: code }))}
            >
              {tCountries(code)}
            </Chip>
          );
        })}
      </div>
    </FormField>
  );
}

function StepLocation({ state, setState }: StepProps) {
  const t = useTranslations('account.onboarding.steps.location');
  const tCities = useTranslations('account.profileFields.cities');
  const toggleCity = (c: string) =>
    setState((p) => ({
      ...p,
      cities: p.cities.includes(c) ? p.cities.filter((x) => x !== c) : [...p.cities, c],
    }));

  return (
    <div className="flex flex-col gap-7">
      <FormField
        label={
          <span className="flex items-center gap-1.5">
            <MapPin aria-hidden className="h-4 w-4 text-text-tertiary" /> {t('citiesLabel')}
          </span>
        }
        description={t('citiesCount', { count: state.cities.length })}
      >
        <div className="flex flex-wrap gap-1.5">
          {CITY_OPTIONS.map((c) => (
            <Chip
              key={c}
              selected={state.cities.includes(c)}
              onClick={() => toggleCity(c)}
            >
              {tCities(c)}
            </Chip>
          ))}
        </div>
      </FormField>
    </div>
  );
}

function StepNotifications({
  state,
  setState,
  emailHint,
}: StepProps & { emailHint: string | null }) {
  const t = useTranslations('account.onboarding.steps.notifications');
  return (
    <div className="flex flex-col gap-6">
      {/* Email channel */}
      <div
        className={[
          'rounded-xl border p-4 transition-colors duration-fast ease-standard',
          state.emailEnabled
            ? 'border-primary-500/40 bg-primary-50/40 dark:bg-primary-500/5'
            : 'border-border bg-surface',
        ].join(' ')}
      >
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
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-text">{t('emailLabel')}</p>
                <p className="text-xs text-text-tertiary">{t('emailHint')}</p>
              </div>
              <Switch
                checked={state.emailEnabled}
                onChange={(e) => setState((p) => ({ ...p, emailEnabled: e.target.checked }))}
                aria-label={t('toggleEmailAriaLabel')}
              />
            </div>
            {state.emailEnabled && emailHint ? (
              <p className="mt-3 text-xs text-text-tertiary">
                {t.rich('alertsSentTo', {
                  email: emailHint,
                  b: (chunks) => (
                    <span className="font-medium text-text-secondary">{chunks}</span>
                  ),
                })}
              </p>
            ) : null}
          </div>
        </div>
      </div>

    </div>
  );
}

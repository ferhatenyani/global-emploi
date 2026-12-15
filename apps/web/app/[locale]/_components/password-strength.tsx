'use client';

import { useTranslations } from 'next-intl';
import { cn } from '@jobmarket/ui';

/**
 * Estimates password strength on a 0-4 scale (weak/medium/strong/excellent).
 * Heuristic: length and character variety. We deliberately keep this in the
 * web app (not the UI package) because it's content-specific copy and a
 * single-screen helper.
 *
 * `labelKey` is an i18n key (not the display text) so `evaluatePassword` stays
 * a pure function usable from server contexts, disabled-state checks, etc. The
 * `PasswordStrength` component resolves the key via `useTranslations`.
 */
export type PasswordScore = 0 | 1 | 2 | 3 | 4;

export type PasswordStrengthLabelKey =
  | 'empty'
  | 'tooShort'
  | 'fair'
  | 'solid'
  | 'excellent';

export interface PasswordEvaluation {
  score: PasswordScore;
  labelKey: PasswordStrengthLabelKey;
  /** Color token used by the meter; matches our success/warning palette. */
  tone: 'neutral' | 'error' | 'warning' | 'info' | 'success';
}

export function evaluatePassword(value: string): PasswordEvaluation {
  if (!value) return { score: 0, labelKey: 'empty', tone: 'neutral' };
  // Score builds from criteria. We start at 1 the moment the user types
  // something so the meter visibly reacts to the first keystroke; reaching
  // "Solide" / "Excellent" still requires length + variety.
  let s = 1;
  if (value.length >= 8) s += 1;
  if (value.length >= 12) s += 1;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value)) s += 1;
  if (value.length >= 10 && /[^\w\s]/.test(value)) s += 1;
  const score = Math.min(4, s) as PasswordScore;
  switch (score) {
    case 0:
    case 1:
      return { score, labelKey: 'tooShort', tone: 'error' };
    case 2:
      return { score, labelKey: 'fair', tone: 'warning' };
    case 3:
      return { score, labelKey: 'solid', tone: 'info' };
    case 4:
    default:
      return { score, labelKey: 'excellent', tone: 'success' };
  }
}

const TONE_FILL: Record<PasswordEvaluation['tone'], string> = {
  neutral: 'bg-border',
  error: 'bg-error-500',
  warning: 'bg-warning-500',
  info: 'bg-info-500',
  success: 'bg-success-500',
};

const TONE_TEXT: Record<PasswordEvaluation['tone'], string> = {
  neutral: 'text-text-tertiary',
  error: 'text-error-600 dark:text-error-400',
  warning: 'text-warning-600 dark:text-warning-400',
  info: 'text-info-600 dark:text-info-300',
  success: 'text-success-600 dark:text-success-400',
};

export interface PasswordStrengthProps {
  value: string;
  /** Display the helper text next to the meter. Defaults true. */
  showLabel?: boolean;
  className?: string;
}

export function PasswordStrength({ value, showLabel = true, className }: PasswordStrengthProps) {
  const t = useTranslations('auth.password.strength');
  const { score, labelKey, tone } = evaluatePassword(value);
  const segments = 4;

  return (
    <div className={cn('flex flex-col gap-1.5', className)} aria-live="polite">
      <div className="flex items-center gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={segments} aria-valuenow={score}>
        {Array.from({ length: segments }).map((_, i) => {
          const active = i < score;
          return (
            <span
              key={i}
              className={cn(
                'h-1 flex-1 rounded-full transition-colors duration-fast ease-standard',
                active ? TONE_FILL[tone] : 'bg-border',
              )}
            />
          );
        })}
      </div>
      {showLabel ? (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className={cn('font-medium', TONE_TEXT[tone])}>{t(labelKey)}</span>
          <span className="text-text-tertiary">{t('hint')}</span>
        </div>
      ) : null}
    </div>
  );
}

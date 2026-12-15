'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { forwardRef, useState, type InputHTMLAttributes } from 'react';
import { Input, cn } from '@jobmarket/ui';

export interface PasswordInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'> {
  /** Forwarded to the underlying Input for invalid styling. */
  invalid?: boolean;
  /** Forwarded to the underlying Input. */
  size?: 'sm' | 'md' | 'lg';
}

/**
 * Composed password field with an integrated show/hide toggle. We compose the
 * existing `Input` primitive rather than create a new one — the toggle sits
 * inside `rightAddon` so the focus ring and a11y hooks stay intact.
 *
 * Note on RTL: the underlying `Input` primitive still uses `right-3`/`pr-9`
 * (physical properties) for its addon slot; this component only owns the
 * outer padding, which is expressed as `pe-11` so it flips with `dir="rtl"`.
 */
export const PasswordInput = forwardRef<HTMLInputElement, PasswordInputProps>(
  function PasswordInput({ className, invalid, size, autoComplete, ...rest }, ref) {
    const [visible, setVisible] = useState(false);
    const t = useTranslations('auth.password.input');
    return (
      <Input
        ref={ref}
        {...rest}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete ?? 'current-password'}
        invalid={invalid}
        size={size}
        className={cn('pe-11', className)}
        rightAddon={
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? t('hideAria') : t('showAria')}
            aria-pressed={visible}
            className="pointer-events-auto inline-flex h-8 w-8 items-center justify-center rounded-md text-text-tertiary transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary-500/30"
          >
            {visible ? (
              <EyeOff aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Eye aria-hidden="true" className="h-4 w-4" />
            )}
          </button>
        }
      />
    );
  },
);

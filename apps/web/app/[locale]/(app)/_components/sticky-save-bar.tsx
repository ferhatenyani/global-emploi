'use client';

import { Save } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@jobmarket/ui';

export interface StickySaveBarProps {
  /** When false the bar is not rendered (no animation; parent owns the toggle). */
  visible: boolean;
  /** Save handler — receives `loading` while running. */
  onSave: () => void;
  /** Reset / cancel handler. */
  onCancel: () => void;
  /** Disables both buttons and swaps the primary CTA icon for a spinner. */
  saving?: boolean;
  /** Override the desktop ("pill") message. Defaults to the i18n `message`. */
  message?: string;
  /** Override the mobile short message. Defaults to the i18n `shortMessage`. */
  shortMessage?: string;
  /** Override the cancel button copy. Defaults to the i18n `cancel`. */
  cancelLabel?: string;
  /** Override the save button copy. Defaults to the i18n `save`. */
  saveLabel?: string;
}

/**
 * Apple-style action bar that materializes when a form is dirty.
 *
 *  - Full-width bottom bar on mobile (respects iOS safe-area inset)
 *  - Floating pill, centered, on ≥sm
 *  - Backdrop-blurred surface so content stays legible underneath
 *  - Single render path consumed by /profile and /settings/notifications
 *    so the affordance is identical across the app.
 */
export function StickySaveBar({
  visible,
  onSave,
  onCancel,
  saving = false,
  message,
  shortMessage,
  cancelLabel,
  saveLabel,
}: StickySaveBarProps) {
  const t = useTranslations('account.stickySaveBar');
  if (!visible) return null;
  const resolvedMessage = message ?? t('message');
  const resolvedShortMessage = shortMessage ?? t('shortMessage');
  const resolvedCancel = cancelLabel ?? t('cancel');
  const resolvedSave = saveLabel ?? t('save');
  return (
    <div
      role="region"
      aria-label={t('regionLabel')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 shadow-lg backdrop-blur sm:bottom-4 sm:start-1/2 sm:end-auto sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:rounded-full sm:border sm:px-4 sm:pb-3 sm:pt-3 sm:shadow-xl"
    >
      <div className="mx-auto flex max-w-3xl items-center gap-2 sm:max-w-none sm:gap-3">
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-warning-500" />
        <p className="hidden flex-1 truncate text-sm font-medium text-text sm:block">{resolvedMessage}</p>
        <p className="flex-1 truncate text-sm font-medium text-text sm:hidden">{resolvedShortMessage}</p>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>
          {resolvedCancel}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={onSave}
          loading={saving}
          leftIcon={!saving ? <Save aria-hidden className="h-4 w-4" /> : undefined}
        >
          {resolvedSave}
        </Button>
      </div>
    </div>
  );
}

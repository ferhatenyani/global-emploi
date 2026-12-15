'use client';

import { useCallback, useEffect } from 'react';

/**
 * Tracks whether a controlled state object has drifted from the
 * last "clean" snapshot (typically the value returned from the server).
 * Used by /profile and /settings/notifications to show the sticky save bar
 * only when there are unsaved changes.
 */
export function useDirtyState<T>(value: T, baseline: T | null): boolean {
  // Cheap deep-equality via JSON snapshot — fine for the small UI objects we track.
  // Derive directly in render; no effect / no state needed.
  if (baseline === null) return false;
  return JSON.stringify(value) !== JSON.stringify(baseline);
}

/**
 * Warn the user before unloading the tab when there are unsaved changes.
 * Helps match the sheet-dismiss-confirm UX rule on the web side.
 */
export function useUnsavedChangesWarning(dirty: boolean, message = 'Vous avez des modifications non enregistrées.') {
  const handler = useCallback(
    (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      // Chrome respects returnValue; the message is mostly ignored by modern browsers.
      e.returnValue = message;
      return message;
    },
    [dirty, message],
  );

  useEffect(() => {
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [handler]);
}

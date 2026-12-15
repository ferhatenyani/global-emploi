// Pure helpers for the /notifications screen. Kept colocated so the page file
// stays focused on the UI; everything here is locale-agnostic — string
// resolution (relative time, status labels, day-bucket labels) is deferred to
// the consumer via next-intl.

import type { Notification } from '@jobmarket/types';

/**
 * Day buckets we group the feed into. We deliberately keep four tiers — anything
 * more granular feels like a log file, anything less and "Hier" disappears into
 * a sea of "Cette semaine".
 */
export type DayBucket = 'today' | 'yesterday' | 'thisWeek' | 'older';

/** i18n key suffix under `account.notifications.list.buckets.<key>` */
export const DAY_BUCKET_ORDER: DayBucket[] = ['today', 'yesterday', 'thisWeek', 'older'];

/**
 * Bucket a notification's createdAt relative to "now". We compare on calendar
 * day boundaries (local TZ) rather than rolling 24h windows so the labels match
 * how users actually think about time.
 */
export function bucketFor(iso: string, now: Date = new Date()): DayBucket {
  const created = new Date(iso);
  const day = startOfDay(created).getTime();
  const today = startOfDay(now).getTime();
  const dayMs = 24 * 60 * 60 * 1000;
  const diffDays = Math.round((today - day) / dayMs);

  if (diffDays <= 0) return 'today';
  if (diffDays === 1) return 'yesterday';
  if (diffDays <= 7) return 'thisWeek';
  return 'older';
}

function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

/**
 * Classify a relative timestamp for the caller so they can pick the right
 * i18n key ("justNow" / "oneMinute" / "minutes" / …). Keeps the boundary logic
 * in one place while letting the UI layer resolve locale-specific copy.
 *
 *   - `justNow` / `oneMinute`: `count` is unused
 *   - `minutes` / `hours` / `days`: `count` is the rounded value
 *   - `date`: outside the "recent" window — caller should format `date` via a
 *     locale-aware `format.dateTime(...)` call.
 */
export type RelativeTimeInfo =
  | { kind: 'justNow' }
  | { kind: 'oneMinute' }
  | { kind: 'minutes'; count: number }
  | { kind: 'hours'; count: number }
  | { kind: 'days'; count: number }
  | { kind: 'date'; date: Date };

export function relativeTimeInfo(iso: string, now: Date = new Date()): RelativeTimeInfo {
  const then = new Date(iso).getTime();
  const diffSec = Math.max(0, Math.round((now.getTime() - then) / 1000));

  if (diffSec < 45) return { kind: 'justNow' };
  if (diffSec < 90) return { kind: 'oneMinute' };

  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return { kind: 'minutes', count: diffMin };

  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return { kind: 'hours', count: diffH };

  const diffD = Math.round(diffH / 24);
  if (diffD < 7) return { kind: 'days', count: diffD };

  return { kind: 'date', date: new Date(iso) };
}

/**
 * Status label and visual variant. We never rely on color alone — every state
 * gets a short text label so screen readers and color-impaired users get the
 * same signal.
 */
export type StatusKey = 'read' | 'sent' | 'queued' | 'failed';

export interface StatusMeta {
  /** i18n key suffix under `account.notifications.status.<key>` */
  key: StatusKey;
  variant: 'success' | 'warning' | 'error' | 'neutral';
}

// Read state is orthogonal to delivery status — a 'sent' notification can also
// be 'read'. We surface read state first because that's what users care about.
export function statusMeta(
  status: Notification['status'],
  readAt?: string | null,
): StatusMeta {
  if (readAt) return { key: 'read', variant: 'neutral' };
  switch (status) {
    case 'sent':
      return { key: 'sent', variant: 'success' };
    case 'read':
      return { key: 'read', variant: 'neutral' };
    case 'queued':
      return { key: 'queued', variant: 'warning' };
    case 'failed':
      return { key: 'failed', variant: 'error' };
  }
}

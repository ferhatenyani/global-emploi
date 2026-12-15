import type { Notification, NotificationChannel, NotificationStatus } from '@jobmarket/types';
import { JOBS } from './jobs';
import { USERS } from './users';
import { makeRng } from '../lib/prng';

const STATUS_WEIGHT: Record<NotificationStatus, number> = {
  sent: 9,
  read: 5,
  queued: 2,
  failed: 1,
};

const CHANNEL_WEIGHT: Record<NotificationChannel, number> = {
  email: 6,
  whatsapp: 4,
};

const SUBJECTS_FR = [
  'Nouvelles offres dans votre domaine',
  'Sélection du jour pour vous',
  'Une offre correspond à votre profil',
  'Récap hebdo de vos offres',
];

const SUBJECTS_EN = [
  'New roles in your field',
  'Today\'s picks for you',
  'A job matches your profile',
  'Your weekly digest',
];

function weighted<T extends string>(rng: ReturnType<typeof makeRng>, weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let p = rng.next() * total;
  for (const [k, w] of entries) {
    p -= w;
    if (p <= 0) return k;
  }
  return entries[entries.length - 1]![0];
}

export function buildNotifications(seed = 31): Notification[] {
  const rng = makeRng(seed);
  const out: Notification[] = [];
  const total = 150;
  const now = Date.parse('2026-06-25T09:00:00.000Z');

  for (let i = 0; i < total; i++) {
    const user = rng.pick(USERS);
    const status = weighted(rng, STATUS_WEIGHT);
    const channel: NotificationChannel = user.notifications.whatsapp ? weighted(rng, CHANNEL_WEIGHT) : 'email';
    const isDigest = rng.chance(0.4);
    const kind: Notification['kind'] = isDigest ? 'digest' : rng.chance(0.95) ? 'job_match' : 'system';
    const subject = user.locale === 'fr' ? rng.pick(SUBJECTS_FR) : rng.pick(SUBJECTS_EN);
    const jobsAttached = rng.pickN(
      JOBS.filter((j) => j.status === 'active' && j.category?.toLowerCase().includes(user.profile.domain.replace('_', ' '))).slice(0, 30),
      isDigest ? rng.int(3, 6) : 1,
    );
    const jobIds = (jobsAttached.length ? jobsAttached : JOBS.slice(0, 1)).map((j) => j.fingerprint);

    const createdAt = new Date(now - rng.int(0, 30 * 24 * 60 * 60 * 1000)).toISOString();
    let sentAt: string | null = null;
    let readAt: string | null = null;
    let errorMessage: string | null = null;

    if (status === 'sent' || status === 'read') {
      sentAt = new Date(Date.parse(createdAt) + rng.int(1, 600) * 1000).toISOString();
      if (status === 'read') {
        readAt = new Date(Date.parse(sentAt) + rng.int(60, 24 * 3600) * 1000).toISOString();
      }
    }
    if (status === 'failed') {
      errorMessage = channel === 'whatsapp'
        ? 'WhatsApp Business: number not on platform'
        : 'SMTP 421: temporary failure, will retry';
    }

    const preview =
      user.locale === 'fr'
        ? `${jobIds.length} offre${jobIds.length > 1 ? 's' : ''} sélectionnée${jobIds.length > 1 ? 's' : ''} pour vous.`
        : `${jobIds.length} job${jobIds.length > 1 ? 's' : ''} curated for you.`;

    out.push({
      id: `n-${i.toString().padStart(4, '0')}`,
      userId: user.id,
      channel,
      status,
      kind,
      subject,
      preview,
      jobIds,
      createdAt,
      sentAt,
      readAt,
      errorMessage,
    });
  }

  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const NOTIFICATIONS: Notification[] = buildNotifications();

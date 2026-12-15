import type { ActivityEntry, ActivityKind } from '@jobmarket/types';
import { ADMINS } from './admins';
import { NOTIFICATIONS } from './notifications';
import { SOURCES } from './sources';
import { USERS } from './users';
import { makeRng } from '../lib/prng';

const MESSAGES_FR: Record<ActivityKind, (label: string) => string> = {
  user_signup: (l) => `${l} a créé un compte.`,
  user_login: (l) => `${l} s'est connecté.`,
  user_suspended: (l) => `Le compte ${l} a été suspendu.`,
  user_reactivated: (l) => `Le compte ${l} a été réactivé.`,
  job_saved: (l) => `${l} a sauvegardé une offre.`,
  job_unsaved: (l) => `${l} a retiré une offre des favoris.`,
  notification_sent: (l) => `Notification envoyée à ${l}.`,
  notification_failed: (l) => `Échec d'envoi à ${l}.`,
  source_run_started: (l) => `Lancement de la source ${l}.`,
  source_run_completed: (l) => `Source ${l} terminée avec succès.`,
  source_run_failed: (l) => `Source ${l} en erreur.`,
  admin_login: (l) => `${l} (admin) s'est connecté.`,
  admin_action: (l) => `Action administrateur : ${l}.`,
};

export function buildActivity(seed = 47): ActivityEntry[] {
  const rng = makeRng(seed);
  const out: ActivityEntry[] = [];
  const now = Date.parse('2026-06-25T09:00:00.000Z');
  const total = 80;

  // User-side events
  for (let i = 0; i < 40; i++) {
    const user = rng.pick(USERS);
    const kind = rng.pick(['user_signup', 'user_login', 'job_saved', 'job_unsaved'] as ActivityKind[]);
    out.push({
      id: `act-${out.length.toString().padStart(4, '0')}`,
      kind,
      actorId: user.id,
      actorLabel: user.fullName,
      targetLabel: null,
      message: MESSAGES_FR[kind](user.fullName),
      createdAt: new Date(now - rng.int(0, 7 * 24 * 3600 * 1000)).toISOString(),
    });
  }

  // Notification events derived from the notification log.
  for (const n of NOTIFICATIONS.slice(0, 25)) {
    const user = USERS.find((u) => u.id === n.userId);
    if (!user) continue;
    const kind: ActivityKind = n.status === 'failed' ? 'notification_failed' : 'notification_sent';
    out.push({
      id: `act-${out.length.toString().padStart(4, '0')}`,
      kind,
      actorId: null,
      actorLabel: 'Système',
      targetLabel: user.fullName,
      message: MESSAGES_FR[kind](user.fullName),
      createdAt: n.sentAt ?? n.createdAt,
    });
  }

  // Source run events
  for (let i = 0; i < 15; i++) {
    const src = rng.pick(SOURCES);
    const kind = rng.pick(['source_run_started', 'source_run_completed', 'source_run_failed'] as ActivityKind[]);
    out.push({
      id: `act-${out.length.toString().padStart(4, '0')}`,
      kind,
      actorId: null,
      actorLabel: 'Pipeline',
      targetLabel: src.label,
      message: MESSAGES_FR[kind](src.label),
      createdAt: new Date(now - rng.int(0, 24 * 3600 * 1000)).toISOString(),
    });
  }

  // Admin actions
  for (let i = 0; i < total - out.length; i++) {
    const admin = rng.pick(ADMINS);
    const action = rng.pick([
      'mise à jour des préférences notifications',
      'réactivation manuelle d\'une source',
      'export CSV utilisateurs',
      'changement de domaine pour un utilisateur',
    ]);
    out.push({
      id: `act-${out.length.toString().padStart(4, '0')}`,
      kind: 'admin_action',
      actorId: admin.id,
      actorLabel: admin.fullName,
      targetLabel: null,
      message: MESSAGES_FR.admin_action(action),
      createdAt: new Date(now - rng.int(0, 14 * 24 * 3600 * 1000)).toISOString(),
    });
  }

  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const ACTIVITY: ActivityEntry[] = buildActivity();

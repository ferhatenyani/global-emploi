import type { ActivityKind, AdminRole, User } from '@jobmarket/types';

/**
 * French labels + variants for the user-related domain concepts used across
 * the users/[id] and users index pages. Kept in one place so the table cell,
 * the detail header, and the activity timeline stay in sync.
 */

export const USER_STATUS_LABELS: Record<User['status'], string> = {
  active: 'Actif',
  pending: 'Non vérifié',
  suspended: 'Suspendu',
};

export function userStatusVariant(s: User['status']): 'success' | 'warning' | 'neutral' | 'error' {
  switch (s) {
    case 'active':
      return 'success';
    case 'pending':
      return 'warning';
    case 'suspended':
      return 'error';
  }
}

export const FREQUENCY_LABELS: Record<'instant' | 'daily' | 'weekly', string> = {
  instant: 'Instantanée',
  daily: 'Quotidien',
  weekly: 'Hebdomadaire',
};

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  super_admin: 'Super-admin',
  admin: 'Administrateur',
  support: 'Support',
};

export function adminRoleVariant(role: AdminRole): 'primary' | 'info' | 'neutral' {
  switch (role) {
    case 'super_admin':
      return 'primary';
    case 'admin':
      return 'info';
    case 'support':
      return 'neutral';
  }
}

export const ACTIVITY_LABELS: Record<ActivityKind, string> = {
  user_signup: 'Inscription',
  user_login: 'Connexion',
  user_suspended: 'Suspension',
  user_reactivated: 'Réactivation',
  job_saved: 'Offre sauvegardée',
  job_unsaved: 'Offre retirée',
  notification_sent: 'Notification envoyée',
  notification_failed: 'Échec de notification',
  source_run_started: 'Exécution démarrée',
  source_run_completed: 'Exécution terminée',
  source_run_failed: 'Échec d\'exécution',
  admin_login: 'Connexion admin',
  admin_action: 'Action admin',
};

export type SignupBucket = 'all' | 'week' | 'month' | 'year';
export type ChannelFilter = 'all' | 'whatsapp' | 'email' | 'none';

export function signupBucketMatches(bucket: SignupBucket, iso: string, now = Date.now()): boolean {
  if (bucket === 'all') return true;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return false;
  const diffDays = (now - t) / (24 * 3600 * 1000);
  if (bucket === 'week') return diffDays <= 7;
  if (bucket === 'month') return diffDays <= 31;
  if (bucket === 'year') return diffDays <= 365;
  return true;
}

export function channelMatches(filter: ChannelFilter, user: User): boolean {
  if (filter === 'all') return true;
  if (filter === 'whatsapp') return user.notifications.whatsapp;
  if (filter === 'email') return user.notifications.email;
  if (filter === 'none') return !user.notifications.whatsapp && !user.notifications.email;
  return true;
}

import type { ContractType, RemoteType, SourceName, StoredJob } from './canonical';

export type ProfessionalDomain =
  | 'tech'
  | 'marketing'
  | 'design'
  | 'sales'
  | 'finance'
  | 'healthcare'
  | 'education'
  | 'logistics'
  | 'customer_service'
  | 'hr'
  | 'legal'
  | 'other';

export type Language = 'fr' | 'en';
export type Locale = 'fr' | 'en';

export interface NotificationPreferences {
  email: boolean;
  whatsapp: boolean;
  frequency: 'instant' | 'daily' | 'weekly';
  domains: ProfessionalDomain[];
  preferredLanguages: Language[];
  /** Daily quiet hours (24h "HH:mm"). Null disables. */
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
}

export interface UserProfile {
  /** Free-form headline ("Senior Frontend Engineer · Paris"). */
  headline: string | null;
  /** Free-form short bio. */
  bio: string | null;
  domain: ProfessionalDomain;
  yearsExperience: number | null;
  /** Skills as plain tags (no separate Skill entity yet). */
  skills: string[];
  desiredContractTypes: ContractType[];
  desiredRemote: RemoteType[];
  desiredLocations: string[];
  desiredSalaryMin: number | null;
  desiredSalaryCurrency: string | null;
  cvUrl: string | null;
  /** WhatsApp E.164 ("+33612345678") — optional. */
  phoneE164: string | null;
  /**
   * User's country of residence — ISO 3166-1 alpha-2 (e.g. "DZ", "FR").
   * Collected during the mandatory setup flow post-signup; seeds the default
   * country filter on /jobs. Null until the user picks one.
   */
  country: string | null;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  locale: Locale;
  createdAt: string;
  lastLoginAt: string | null;
  status: 'active' | 'pending' | 'suspended';
  /** Backed by profiles.role on Supabase. Optional so mock fixtures need not set it. */
  role?: 'user' | 'admin';
  /**
   * ISO timestamp set by the setup-account flow on successful submit. Null
   * means the user still owes the mandatory setup and the middleware will
   * redirect protected-route requests to /onboarding.
   */
  onboardingCompletedAt: string | null;
  profile: UserProfile;
  notifications: NotificationPreferences;
  savedJobIds: string[];
}

export type AdminRole = 'super_admin' | 'admin' | 'support';

export interface AdminUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: AdminRole;
  createdAt: string;
  lastLoginAt: string | null;
  status: 'active' | 'suspended';
}

export type NotificationChannel = 'email' | 'whatsapp';
export type NotificationStatus = 'queued' | 'sent' | 'failed' | 'read';

export interface Notification {
  id: string;
  userId: string;
  channel: NotificationChannel;
  status: NotificationStatus;
  /** What the notification is about. Job-match is the primary case. */
  kind: 'job_match' | 'digest' | 'system';
  subject: string;
  preview: string;
  /** Jobs the notification surfaced (ids only). */
  jobIds: string[];
  createdAt: string;
  sentAt: string | null;
  readAt: string | null;
  errorMessage: string | null;
}

export interface SourceHealth {
  name: SourceName;
  /** Pretty label for the admin UI. */
  label: string;
  enabled: boolean;
  status: 'healthy' | 'degraded' | 'down' | 'paused';
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastErrorMessage: string | null;
  jobsFetchedLastRun: number;
  jobsActive: number;
  /** Average run duration in ms across the last N runs. */
  avgRunDurationMs: number | null;
  /** Sources have very different rate-limit shapes; expose a soft caption. */
  rateLimitCaption: string | null;
}

export type ActivityKind =
  | 'user_signup'
  | 'user_login'
  | 'user_suspended'
  | 'user_reactivated'
  | 'job_saved'
  | 'job_unsaved'
  | 'notification_sent'
  | 'notification_failed'
  | 'source_run_started'
  | 'source_run_completed'
  | 'source_run_failed'
  | 'admin_login'
  | 'admin_action';

export interface ActivityEntry {
  id: string;
  kind: ActivityKind;
  actorId: string | null;
  actorLabel: string;
  targetLabel: string | null;
  message: string;
  createdAt: string;
}

export interface Pagination<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export type SortDirection = 'asc' | 'desc';

export interface JobFilters {
  query?: string;
  locations?: string[];
  countries?: string[];
  contractTypes?: ContractType[];
  isRemote?: RemoteType[];
  salaryMin?: number | null;
  salaryMax?: number | null;
  sources?: SourceName[];
  languages?: Language[];
  /** Posted within the last N days. */
  postedWithin?: 1 | 3 | 7 | 14 | 30 | null;
  savedOnly?: boolean;
}

export interface JobSort {
  by: 'relevance' | 'posted_date' | 'salary' | 'company';
  direction: SortDirection;
}

export interface NotificationFilters {
  userId?: string;
  channel?: NotificationChannel;
  status?: NotificationStatus;
  kind?: Notification['kind'];
  query?: string;
  /** Only unread rows: status='sent' AND read_at IS NULL. */
  unreadOnly?: boolean;
  /** ISO string. Only rows with created_at >= this timestamp. */
  createdSince?: string;
}

export interface UserFilters {
  query?: string;
  status?: User['status'];
  domain?: ProfessionalDomain;
  /** Multi-domain filter for admin views. Ignored by the mock repo. */
  domainSlugs?: ProfessionalDomain[];
  /**
   * Filter by notification channel opt-in.
   *   'email'    → notify_email = true
   *   'whatsapp' → notify_whatsapp = true
   *   'none'     → both flags false
   * Ignored by the mock repo.
   */
  notifyChannel?: NotificationChannel | 'none';
  /** ISO string. Only rows with created_at >= this timestamp. */
  createdSince?: string;
}

export interface UserSort {
  by: 'created_at' | 'full_name' | 'email';
  direction: SortDirection;
}

export interface ActivityFilters {
  kind?: ActivityKind;
  actorId?: string;
  query?: string;
}

/** Job as displayed in the UI: the stored job plus a UI id alias. */
export interface JobView extends StoredJob {
  /** Stable UI id == fingerprint. We expose `id` so cards/links don't reach into fingerprint. */
  id: string;
}

export const PROFESSIONAL_DOMAINS: ProfessionalDomain[] = [
  'tech',
  'marketing',
  'design',
  'sales',
  'finance',
  'healthcare',
  'education',
  'logistics',
  'customer_service',
  'hr',
  'legal',
  'other',
];

export const PROFESSIONAL_DOMAIN_LABELS_FR: Record<ProfessionalDomain, string> = {
  tech: 'Tech',
  marketing: 'Marketing',
  design: 'Design',
  sales: 'Commercial',
  finance: 'Finance',
  healthcare: 'Santé',
  education: 'Éducation',
  logistics: 'Logistique',
  customer_service: 'Service client',
  hr: 'Ressources humaines',
  legal: 'Juridique',
  other: 'Autre',
};

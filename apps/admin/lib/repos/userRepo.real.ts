import type {
  ContractType,
  Language,
  NotificationPreferences,
  Pagination,
  ProfessionalDomain,
  RemoteType,
  User,
  UserProfile,
} from '@jobmarket/types';
import {
  type UpdateUserPatch,
  type UserRepo,
} from '@jobmarket/mock';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import { capLen, escapeOrToken, FILTER_LIMITS } from './_postgrest';

type SupabaseBrowserClient = ReturnType<typeof createClient>;

// One row out of `public.profiles` joined with `public.domains.slug`. Mirrors
// the web app's userRepo.real.ts (shared shape on purpose — same table).
interface ProfileRow {
  id: string;
  full_name: string | null;
  email: string | null;
  domain_id: string | null;
  preferred_locations: string[] | null;
  notify_email: boolean;
  notify_whatsapp: boolean;
  whatsapp_number: string | null;
  role: string;
  status: string;
  country: string | null;
  onboarding_completed_at: string | null;
  created_at: string;
  updated_at: string;
  domains: { slug: string } | null;
}

const PROFILE_COLS =
  'id,full_name,email,domain_id,preferred_locations,notify_email,notify_whatsapp,whatsapp_number,role,status,country,onboarding_completed_at,created_at,updated_at,domains:domain_id(slug)';

// profiles.status is 'active'|'suspended' (migration 0027). The User type also
// allows 'pending' (unverified) which lives in the mock world only — the DB
// never carries it. Map defensively so a future schema change can't crash.
function statusFromRow(s: string | null | undefined): User['status'] {
  if (s === 'suspended') return 'suspended';
  return 'active';
}

// Same bucket map as apps/web/lib/repos/userRepo.real.ts — kept in sync by hand
// for now (recommendation C from FRONTEND_WIRING.md). Promotable to packages/
// the day a third call site needs it.
const DOMAIN_BUCKET: Record<string, ProfessionalDomain> = {
  'software-backend': 'tech',
  'software-frontend': 'tech',
  'software-fullstack': 'tech',
  'software-mobile': 'tech',
  devops: 'tech',
  'data-engineering': 'tech',
  'data-science': 'tech',
  'ai-ml': 'tech',
  security: 'tech',
  'qa-test': 'tech',
  product: 'tech',
  'design-ux': 'design',
  marketing: 'marketing',
  sales: 'sales',
  'customer-success': 'customer_service',
  hr: 'hr',
  finance: 'finance',
  legal: 'legal',
  operations: 'logistics',
  'project-management': 'other',
  healthcare: 'healthcare',
  education: 'education',
  'engineering-civil': 'other',
  manufacturing: 'other',
  hospitality: 'other',
  retail: 'sales',
  transport: 'logistics',
  construction: 'other',
  other: 'other',
};

const DOMAIN_REPRESENTATIVE: Record<ProfessionalDomain, string> = {
  tech: 'software-fullstack',
  marketing: 'marketing',
  design: 'design-ux',
  sales: 'sales',
  finance: 'finance',
  healthcare: 'healthcare',
  education: 'education',
  logistics: 'operations',
  customer_service: 'customer-success',
  hr: 'hr',
  legal: 'legal',
  other: 'other',
};

function bucketDomain(slug: string | null | undefined): ProfessionalDomain {
  if (!slug) return 'other';
  return DOMAIN_BUCKET[slug] ?? 'other';
}

// Mirror of the validators in apps/web/lib/repos/userRepo.real.ts. Same column,
// same shape; duplicated by hand because the two apps don't yet share a
// packages/* repos package. Keep in lockstep.
const E164_RE = /^\+[1-9]\d{1,14}$/;
const FULL_NAME_MAX = 120;

function sanitizeFullName(input: unknown): string | null {
  if (input === null) return null;
  if (typeof input !== 'string') {
    throw new Error('Le nom complet doit être une chaîne.');
  }
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.length > FULL_NAME_MAX) {
    throw new Error(`Le nom complet ne peut pas dépasser ${FULL_NAME_MAX} caractères.`);
  }
  return trimmed;
}

function sanitizePhoneE164(input: unknown): string | null {
  if (input === null) return null;
  if (typeof input !== 'string') {
    throw new Error('Le numéro WhatsApp doit être une chaîne.');
  }
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (!E164_RE.test(trimmed)) {
    throw new Error('Format WhatsApp invalide. Attendu : +<indicatif><numéro>, ex. +33612345678.');
  }
  return trimmed;
}

// Bound the free-form locations array before it hits the text[] column. Mirrors
// apps/web/lib/repos/userRepo.real.ts so an admin editing their own row can't
// stuff an unbounded array of long strings into preferred_locations.
const LOCATIONS_MAX = 50;
const LOCATION_LEN_MAX = 120;
function sanitizeLocations(input: unknown): string[] {
  if (!Array.isArray(input)) {
    throw new Error('Les localisations doivent être une liste.');
  }
  const cleaned = input
    .filter((v): v is string => typeof v === 'string')
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => (v.length > LOCATION_LEN_MAX ? v.slice(0, LOCATION_LEN_MAX) : v));
  return Array.from(new Set(cleaned)).slice(0, LOCATIONS_MAX);
}

function defaultProfile(
  domain: ProfessionalDomain,
  locations: string[],
  phone: string | null,
  country: string | null,
): UserProfile {
  return {
    headline: null,
    bio: null,
    domain,
    yearsExperience: null,
    skills: [],
    desiredContractTypes: [] as ContractType[],
    desiredRemote: [] as RemoteType[],
    desiredLocations: locations,
    desiredSalaryMin: null,
    desiredSalaryCurrency: null,
    cvUrl: null,
    phoneE164: phone,
    country,
  };
}

function defaultNotifications(email: boolean, whatsapp: boolean): NotificationPreferences {
  return {
    email,
    whatsapp,
    frequency: 'daily',
    domains: [],
    preferredLanguages: ['fr'] as Language[],
    quietHoursStart: null,
    quietHoursEnd: null,
  };
}

// Build a User from a profile row alone. The admin surface can't reach
// auth.users for arbitrary ids (anon-key client, no service role), so we
// synthesize the fields that would normally come from auth metadata.
function profileToUser(profile: ProfileRow): User {
  const domain = bucketDomain(profile.domains?.slug);
  return {
    id: profile.id,
    email: profile.email ?? '',
    fullName: profile.full_name ?? '',
    avatarUrl: null,
    locale: 'fr',
    createdAt: profile.created_at,
    lastLoginAt: null,
    status: statusFromRow(profile.status),
    role: profile.role === 'admin' ? 'admin' : 'user',
    onboardingCompletedAt: profile.onboarding_completed_at ?? null,
    profile: defaultProfile(
      domain,
      profile.preferred_locations ?? [],
      profile.whatsapp_number,
      profile.country ?? null,
    ),
    notifications: defaultNotifications(profile.notify_email, profile.notify_whatsapp),
    savedJobIds: [],
  };
}

function authUserToUser(authUser: SupabaseUser, profile: ProfileRow | null): User {
  const domain = bucketDomain(profile?.domains?.slug);
  return {
    id: authUser.id,
    email: profile?.email ?? authUser.email ?? '',
    fullName: profile?.full_name ?? (authUser.user_metadata?.full_name as string | undefined) ?? '',
    avatarUrl: null,
    locale: 'fr',
    createdAt: profile?.created_at ?? authUser.created_at,
    lastLoginAt: authUser.last_sign_in_at ?? null,
    status: statusFromRow(profile?.status),
    role: profile?.role === 'admin' ? 'admin' : 'user',
    onboardingCompletedAt: profile?.onboarding_completed_at ?? null,
    profile: defaultProfile(
      domain,
      profile?.preferred_locations ?? [],
      profile?.whatsapp_number ?? null,
      profile?.country ?? null,
    ),
    notifications: defaultNotifications(profile?.notify_email ?? false, profile?.notify_whatsapp ?? false),
    savedJobIds: [],
  };
}

async function readProfile(supabase: SupabaseBrowserClient, userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLS)
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as unknown as ProfileRow | null) ?? null;
}

async function resolveDomainIdIfChanged(
  supabase: SupabaseBrowserClient,
  currentDomainSlug: string | null,
  nextDomain: ProfessionalDomain,
): Promise<string | null | undefined> {
  const currentBucket = bucketDomain(currentDomainSlug);
  if (currentBucket === nextDomain) return undefined;
  const slug = DOMAIN_REPRESENTATIVE[nextDomain];
  const { data, error } = await supabase
    .from('domains')
    .select('id')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { id: string } | null)?.id ?? null;
}

export const userRepo: UserRepo = {
  async currentUser(): Promise<User> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) throw new Error(error?.message ?? 'Aucune session active');
    const profile = await readProfile(supabase, data.user.id);
    return authUserToUser(data.user, profile);
  },

  async byId(id: string): Promise<User | null> {
    const supabase = createClient();
    const profile = await readProfile(supabase, id);
    if (!profile) return null;
    return profileToUser(profile);
  },

  async list(args = {}): Promise<Pagination<User>> {
    const filters = args.filters;
    const sort = args.sort ?? { by: 'created_at' as const, direction: 'desc' as const };
    const page = Math.max(1, args.page ?? 1);
    const pageSize = Math.min(FILTER_LIMITS.PAGE_SIZE_MAX, args.pageSize ?? 20);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    // Bucket → slugs: reverse of DOMAIN_BUCKET. Built once per call because
    // it's cheap and stays in sync with the bucket map without a separate copy.
    const bucketToSlugs = new Map<ProfessionalDomain, string[]>();
    for (const [slug, bucket] of Object.entries(DOMAIN_BUCKET)) {
      const arr = bucketToSlugs.get(bucket) ?? [];
      arr.push(slug);
      bucketToSlugs.set(bucket, arr);
    }

    const supabase = createClient();
    // `domains:domain_id!inner(slug)` keeps the join for domain-bucket filtering
    // when we need it; PostgREST falls back to LEFT JOIN when no `.in()` on the
    // embedded resource is set, so leaving it as !inner is fine (a profile
    // without a domain still appears via the default record) — but we need to
    // switch to a plain left join for the no-domain-filter case so we don't
    // drop those rows. Build the select string dynamically.
    const bucketFilter =
      filters?.domain
        ? [filters.domain]
        : filters?.domainSlugs && filters.domainSlugs.length > 0
          ? filters.domainSlugs
          : null;
    const joinKind = bucketFilter ? '!inner' : '';
    const select =
      'id,full_name,email,domain_id,preferred_locations,notify_email,notify_whatsapp,' +
      'whatsapp_number,role,status,created_at,updated_at,' +
      `domains:domain_id${joinKind}(slug)`;

    let q = supabase.from('profiles').select(select, { count: 'exact' });

    if (filters?.query) {
      const esc = escapeOrToken(capLen(filters.query, FILTER_LIMITS.QUERY_MAX_CHARS));
      if (esc) q = q.or(`full_name.ilike.%${esc}%,email.ilike.%${esc}%`);
    }

    // Filter by status (migration 0027). The DB carries 'active'|'suspended'
    // only; the User type's 'pending' resolves to an empty set (mock-only
    // value — no row would ever match).
    if (filters?.status === 'pending') {
      return { items: [], total: 0, page, pageSize, hasMore: false };
    }
    if (filters?.status === 'active' || filters?.status === 'suspended') {
      q = q.eq('status', filters.status);
    }

    if (bucketFilter) {
      // Expand bucket(s) to their constituent slugs, then filter through the
      // inner join. `domains.slug` is the PostgREST syntax for an embedded col.
      const slugs = bucketFilter.flatMap((b) => bucketToSlugs.get(b) ?? []);
      if (slugs.length === 0) {
        return { items: [], total: 0, page, pageSize, hasMore: false };
      }
      q = q.in('domains.slug', slugs);
    }

    if (filters?.notifyChannel === 'email') q = q.eq('notify_email', true);
    else if (filters?.notifyChannel === 'whatsapp') q = q.eq('notify_whatsapp', true);
    else if (filters?.notifyChannel === 'none')
      q = q.eq('notify_email', false).eq('notify_whatsapp', false);
    if (filters?.createdSince) q = q.gte('created_at', filters.createdSince);

    // Sort: whitelisted columns only (client passes 'created_at' | 'full_name' |
    // 'email' via UserSort). No user-controlled column name reaches SQL.
    q = q.order(sort.by, { ascending: sort.direction === 'asc' }).range(from, to);

    const { data, error, count } = await q;
    if (error) throw new Error(error.message);

    const items = (data ?? []).map((row) => profileToUser(row as unknown as ProfileRow));
    const total = count ?? items.length;
    return {
      items,
      total,
      page,
      pageSize,
      hasMore: from + items.length < total,
    };
  },

  async update(id: string, patch: UpdateUserPatch): Promise<User> {
    const supabase = createClient();
    const current = await readProfile(supabase, id);

    const update: Record<string, unknown> = {};
    if (patch.fullName !== undefined) update.full_name = sanitizeFullName(patch.fullName);
    if (patch.profile?.phoneE164 !== undefined) {
      update.whatsapp_number = sanitizePhoneE164(patch.profile.phoneE164);
    }
    if (patch.profile?.desiredLocations !== undefined) {
      update.preferred_locations = sanitizeLocations(patch.profile.desiredLocations);
    }
    if (patch.notifications?.email !== undefined) update.notify_email = patch.notifications.email;
    if (patch.notifications?.whatsapp !== undefined) update.notify_whatsapp = patch.notifications.whatsapp;

    if (patch.profile?.domain !== undefined) {
      const nextDomainId = await resolveDomainIdIfChanged(
        supabase,
        current?.domains?.slug ?? null,
        patch.profile.domain,
      );
      if (nextDomainId !== undefined) update.domain_id = nextDomainId;
    }

    if (Object.keys(update).length > 0) {
      // Admins editing other users' profiles is blocked by the user-side UPDATE
      // policy (it pins role *and* the row id to auth.uid()). Cross-user edits
      // need a dedicated admin RPC — fail loud rather than silently writing to
      // an in-memory mock the caller would never see.
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user || auth.user.id !== id) {
        throw new Error("La modification d'un autre utilisateur n'est pas disponible.");
      }
      const { error } = await supabase.from('profiles').update(update).eq('id', id);
      if (error) throw new Error(error.message);
    }

    const refreshed = await readProfile(supabase, id);
    if (!refreshed) throw new Error(`profile ${id} not found`);
    return profileToUser(refreshed);
  },

  async suspend(userId: string): Promise<User> {
    return setStatus(userId, 'suspended');
  },
  async reactivate(userId: string): Promise<User> {
    return setStatus(userId, 'active');
  },
};

// Shared body for suspend/reactivate. Routes through the Next.js admin Route
// Handler (apps/admin/app/api/users/[id]/status/route.ts) rather than calling
// the RPC directly — the handler chains the RPC with auth.admin.signOut() for
// instant session revocation, which only the service-role key can do. The RPC
// itself still gates on is_admin() and blocks self-targeting (migration 0027),
// so even a malicious admin couldn't bypass it by hitting the RPC directly.
async function setStatus(userId: string, next: 'active' | 'suspended'): Promise<User> {
  let res: Response;
  try {
    res = await fetch(`/api/users/${encodeURIComponent(userId)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
  } catch {
    throw new Error('Connexion impossible. Vérifiez votre réseau.');
  }

  if (!res.ok) {
    let payload: { error?: string } = {};
    try {
      payload = (await res.json()) as { error?: string };
    } catch {
      // swallow — fall back to status-code-based message
    }
    const msg = payload.error ?? '';
    if (res.status === 403 || /forbidden/i.test(msg)) {
      throw new Error('Action réservée aux administrateurs.');
    }
    if (res.status === 401) {
      throw new Error('Session expirée. Reconnectez-vous.');
    }
    if (res.status === 429) {
      throw new Error('Trop de tentatives. Réessayez dans une minute.');
    }
    if (/cannot change own status/i.test(msg)) {
      throw new Error('Vous ne pouvez pas modifier votre propre statut.');
    }
    if (/invalid status/i.test(msg)) {
      throw new Error('Statut invalide.');
    }
    throw new Error(msg || 'La mise à jour du statut a échoué.');
  }

  const supabase = createClient();
  const refreshed = await readProfile(supabase, userId);
  if (!refreshed) throw new Error(`profile ${userId} not found`);
  return profileToUser(refreshed);
}

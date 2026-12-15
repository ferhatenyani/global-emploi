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
import type { UpdateUserPatch, UserRepo } from '@jobmarket/mock';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

type SupabaseBrowserClient = ReturnType<typeof createClient>;

// Row shape for `public.profiles` joined with `public.domains.slug`.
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

// Mirror of apps/admin/lib/repos/userRepo.real.ts statusFromRow — see migration
// 0027. DB carries 'active'|'suspended' only; User['status'] also allows
// 'pending' (mock-only). A suspended row should never actually reach the web
// app because the middleware signs the session out, but if it does we surface
// the truth to the UI rather than lying.
function statusFromRow(s: string | null | undefined): User['status'] {
  if (s === 'suspended') return 'suspended';
  return 'active';
}

// DB slugs → UI union (recommendation C from FRONTEND_WIRING.md).
// Unknown slugs fall back to 'other' in `bucketDomain`.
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

// Reverse map for writes — one representative DB slug per UI bucket.
// Used only when a user actively changes their domain bucket; existing
// sub-bucket choices (e.g. 'software-backend' under 'tech') are preserved
// because `update` only writes domain_id if the bucket actually changed.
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

// E.164: '+' followed by 1–15 digits, leading digit non-zero. Same shape the
// 0002 migration comment documents for `profiles.whatsapp_number`, now enforced
// client-side as well so the column never receives a garbage string.
const E164_RE = /^\+[1-9]\d{1,14}$/;
// ISO 3166-1 alpha-2. Same shape the profiles_country_check constraint in
// migration 0041 enforces; validating client-side too surfaces junk as a
// friendly error instead of an opaque 23514 postgres violation.
const ISO2_RE = /^[A-Z]{2}$/;
const FULL_NAME_MAX = 120;

// Normalise + validate the fields we accept on a profile update. Throws a
// user-facing French error message on bad input so the calling page can show
// it via toast/inline error rather than letting the DB reject the row.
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

function sanitizeCountry(input: unknown): string | null {
  if (input === null) return null;
  if (typeof input !== 'string') {
    throw new Error('Le code pays doit être une chaîne.');
  }
  const upper = input.trim().toUpperCase();
  if (!upper) return null;
  if (!ISO2_RE.test(upper)) {
    throw new Error('Code pays invalide. Format attendu : ISO 3166-1 alpha-2 (ex. DZ, FR).');
  }
  return upper;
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

// Bound the free-form locations array before it hits the text[] column: cap the
// count and per-entry length, drop blanks, and enforce string type. Without this
// a client could stuff an unbounded array of long strings into its own row.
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
  // De-dupe and cap the count.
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

export function shallowUserFromAuth(authUser: SupabaseUser, overrides: Partial<User> = {}): User {
  return {
    id: authUser.id,
    email: authUser.email ?? '',
    fullName: (authUser.user_metadata?.full_name as string | undefined) ?? '',
    avatarUrl: null,
    locale: 'fr',
    createdAt: authUser.created_at,
    lastLoginAt: authUser.last_sign_in_at ?? null,
    status: 'active',
    onboardingCompletedAt: null,
    profile: defaultProfile('other', [], null, null),
    notifications: defaultNotifications(false, false),
    savedJobIds: [],
    ...overrides,
  };
}

function toUser(authUser: SupabaseUser, profile: ProfileRow | null, savedJobIds: string[]): User {
  const domain = bucketDomain(profile?.domains?.slug);
  const locations = profile?.preferred_locations ?? [];
  return {
    id: authUser.id,
    email: profile?.email ?? authUser.email ?? '',
    fullName: profile?.full_name ?? (authUser.user_metadata?.full_name as string | undefined) ?? '',
    avatarUrl: null,
    locale: 'fr',
    createdAt: profile?.created_at ?? authUser.created_at,
    lastLoginAt: authUser.last_sign_in_at ?? null,
    status: statusFromRow(profile?.status),
    onboardingCompletedAt: profile?.onboarding_completed_at ?? null,
    profile: defaultProfile(
      domain,
      locations,
      profile?.whatsapp_number ?? null,
      profile?.country ?? null,
    ),
    notifications: defaultNotifications(profile?.notify_email ?? false, profile?.notify_whatsapp ?? false),
    savedJobIds,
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

async function readSavedJobIds(supabase: SupabaseBrowserClient, userId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('saved_jobs')
    .select('job_fingerprint')
    .eq('user_id', userId);
  if (error) {
    // saved_jobs is per-user RLS — failure here shouldn't break profile load.
    // Log and fall back to empty list; step 3 owns this surface.
    console.warn('[userRepo] saved_jobs read failed:', error.message);
    return [];
  }
  return (data ?? []).map((r) => (r as { job_fingerprint: string }).job_fingerprint);
}

/**
 * Hydrate a full `User` from a Supabase auth user. Shared with `authRepo.real.ts`
 * so `login()`/`currentUser()` return the same shape as `userRepo.currentUser()`.
 */
export async function loadUserByAuthUser(
  supabase: SupabaseBrowserClient,
  authUser: SupabaseUser,
): Promise<User> {
  const [profile, savedJobIds] = await Promise.all([
    readProfile(supabase, authUser.id),
    readSavedJobIds(supabase, authUser.id),
  ]);
  return toUser(authUser, profile, savedJobIds);
}

// Resolve a UI-bucket domain to a DB slug ID, only when the bucket actually
// changed vs the user's current pick. Preserves sub-bucket fidelity for the
// no-change case (recommendation C: bucket on read, no overwrite on write).
async function resolveDomainIdIfChanged(
  supabase: SupabaseBrowserClient,
  currentDomainSlug: string | null,
  nextDomain: ProfessionalDomain,
): Promise<string | null | undefined> {
  const currentBucket = bucketDomain(currentDomainSlug);
  if (currentBucket === nextDomain) return undefined; // no change → don't touch domain_id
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
    return loadUserByAuthUser(supabase, data.user);
  },

  async byId(id: string): Promise<User | null> {
    const supabase = createClient();
    const profile = await readProfile(supabase, id);
    if (!profile) return null;
    // We can't reach into auth.users for arbitrary ids from the browser — build
    // a User from the profile row alone. Admin surfaces that need richer data
    // will land in step 4 with the admin RPC path.
    const fakeAuthUser = {
      id: profile.id,
      email: profile.email ?? '',
      created_at: profile.created_at,
      last_sign_in_at: null,
      user_metadata: { full_name: profile.full_name ?? '' },
    } as unknown as SupabaseUser;
    const savedJobIds = await readSavedJobIds(supabase, id);
    return toUser(fakeAuthUser, profile, savedJobIds);
  },

  async update(id: string, patch: UpdateUserPatch): Promise<User> {
    const supabase = createClient();

    // Defense-in-depth: a user may only edit their OWN profile. RLS already
    // pins profiles UPDATE to auth.uid(), but pinning identity here too means a
    // mismatched id fails fast with a clear error instead of a silent 0-row
    // update. Mirrors the admin userRepo's explicit self-target check.
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user || auth.user.id !== id) {
      throw new Error('Non autorisé à modifier ce profil.');
    }

    // Read current state once so we can (a) compute domain bucket diffs and
    // (b) return a fully-hydrated User after the write.
    const current = await readProfile(supabase, id);

    const update: Record<string, unknown> = {};

    if (patch.fullName !== undefined) update.full_name = sanitizeFullName(patch.fullName);
    // email is intentionally not pushed to profiles here — auth.users.email is
    // the source of truth and changing it requires the email-change flow.
    if (patch.profile?.phoneE164 !== undefined) {
      update.whatsapp_number = sanitizePhoneE164(patch.profile.phoneE164);
    }
    if (patch.profile?.desiredLocations !== undefined) {
      update.preferred_locations = sanitizeLocations(patch.profile.desiredLocations);
    }
    if (patch.profile?.country !== undefined) {
      update.country = sanitizeCountry(patch.profile.country);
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

    // Onboarding-completion marker: client passes `onboardingCompleted: true`;
    // we always coerce the timestamp server-side so the caller cannot forge
    // an arbitrary value. Same idempotent semantics as re-running onboarding.
    if (patch.onboardingCompleted === true) {
      update.onboarding_completed_at = new Date().toISOString();
    }

    if (Object.keys(update).length > 0) {
      const { error } = await supabase.from('profiles').update(update).eq('id', id);
      if (error) throw new Error(error.message);
    }

    // Re-read so the returned User reflects what's actually in the DB (incl.
    // any fields we silently dropped because they have no column yet).
    return this.currentUser();
  },

  // Admin-only surfaces. The web app never invokes these (grep is clean); the
  // admin app has its own userRepo.real.ts with proper Supabase implementations.
  // Throw loudly instead of silently returning seeded fixtures — a mock in the
  // end-user app was misleading and served no purpose.
  async list(): Promise<Pagination<User>> {
    throw new Error('userRepo.list: admin-only, not available in the web app.');
  },
  async suspend(): Promise<User> {
    throw new Error('userRepo.suspend: admin-only, not available in the web app.');
  },
  async reactivate(): Promise<User> {
    throw new Error('userRepo.reactivate: admin-only, not available in the web app.');
  },
};

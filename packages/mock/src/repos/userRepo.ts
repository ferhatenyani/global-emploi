import type {
  Pagination,
  User,
  UserFilters,
  UserProfile,
  UserSort,
  NotificationPreferences,
} from '@jobmarket/types';
import { DEMO_USER_ID, USERS } from '../data/users';
import { delay } from '../lib/latency';

const userIndex: Map<string, User> = new Map(USERS.map((u) => [u.id, structuredClone(u)]));

export interface UserListArgs {
  filters?: UserFilters;
  page?: number;
  pageSize?: number;
  sort?: UserSort;
}

function filterUsers(filters: UserFilters | undefined): User[] {
  let pool = Array.from(userIndex.values());
  if (!filters) return pool;
  if (filters.query) {
    const q = filters.query.toLowerCase();
    pool = pool.filter(
      (u) =>
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.profile.headline?.toLowerCase().includes(q),
    );
  }
  if (filters.status) pool = pool.filter((u) => u.status === filters.status);
  if (filters.domain) pool = pool.filter((u) => u.profile.domain === filters.domain);
  return pool;
}

export interface UpdateUserPatch {
  fullName?: string;
  email?: string;
  avatarUrl?: string | null;
  locale?: User['locale'];
  status?: User['status'];
  /**
   * Marker for the setup-account flow. `true` means "mark completed now" —
   * the real repo coerces to `now()` server-side so the caller cannot forge
   * a timestamp. `false` is a mock-only escape hatch used by authRepo.signup
   * to rewind a fresh signup back to pending; the real repo ignores the
   * `false` case (onboarding only ever moves forward in production).
   */
  onboardingCompleted?: boolean;
  profile?: Partial<UserProfile>;
  notifications?: Partial<NotificationPreferences>;
}

export interface UserRepo {
  currentUser(): Promise<User>;
  byId(id: string): Promise<User | null>;
  update(id: string, patch: UpdateUserPatch): Promise<User>;
  list(args?: UserListArgs): Promise<Pagination<User>>;
  suspend(id: string): Promise<User>;
  reactivate(id: string): Promise<User>;
}

export const userRepo: UserRepo = {
  async currentUser() {
    const user = userIndex.get(DEMO_USER_ID);
    if (!user) throw new Error('demo user missing');
    return delay(structuredClone(user));
  },

  async byId(id) {
    const u = userIndex.get(id);
    return delay(u ? structuredClone(u) : null);
  },

  async update(id, patch) {
    const u = userIndex.get(id);
    if (!u) throw new Error(`user ${id} not found`);
    // Split off the sentinel so it doesn't get spread onto User as-is.
    const { onboardingCompleted, ...rest } = patch;
    const merged: User = {
      ...u,
      ...rest,
      profile: { ...u.profile, ...(patch.profile ?? {}) },
      notifications: { ...u.notifications, ...(patch.notifications ?? {}) },
      onboardingCompletedAt:
        onboardingCompleted === true
          ? new Date().toISOString()
          : onboardingCompleted === false
            ? null
            : u.onboardingCompletedAt,
    };
    userIndex.set(id, merged);
    return delay(structuredClone(merged));
  },

  async list(args = {}) {
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;
    const pool = filterUsers(args.filters).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    const start = (page - 1) * pageSize;
    const items = pool.slice(start, start + pageSize).map((u) => structuredClone(u));
    return delay({
      items,
      total: pool.length,
      page,
      pageSize,
      hasMore: start + pageSize < pool.length,
    });
  },

  async suspend(id) {
    return this.update(id, { status: 'suspended' });
  },

  async reactivate(id) {
    return this.update(id, { status: 'active' });
  },
};

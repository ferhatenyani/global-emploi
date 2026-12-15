'use client';

import useSWR, { useSWRConfig, type SWRConfiguration } from 'swr';
import type { User } from '@jobmarket/types';
import { userRepo } from '@/lib/repos';

// SWR key. Stable across the whole web app so every page that consumes the
// current user shares the same cache entry; navigating between /jobs and
// /profile no longer re-fetches userRepo.currentUser() each time.
export const CURRENT_USER_KEY = 'currentUser';

const DEFAULT_CONFIG: SWRConfiguration<User> = {
  // The user object doesn't change mid-session except when WE mutate it (save
  // profile, suspend, sign out). Polling adds nothing; SWR's tab-focus
  // revalidate gives us a free "refresh on come-back" pass.
  revalidateOnFocus: true,
  revalidateOnReconnect: true,
  shouldRetryOnError: false,
  dedupingInterval: 5_000,
};

/**
 * Shared hook backing `userRepo.currentUser()`. Replaces the previous
 * useEffect+useState pattern that every page repeated, which made the user
 * dropdown flicker on every navigation. SWR returns the cached User instantly
 * on subsequent renders and revalidates in the background.
 *
 * Mutation: after `userRepo.update`, call `mutate(CURRENT_USER_KEY)` from
 * `useSWRConfig` to trigger a refetch; or pass the optimistic shape directly
 * via `mutate(CURRENT_USER_KEY, optimisticUser, { revalidate: true })`.
 */
export function useCurrentUser(config?: SWRConfiguration<User>) {
  return useSWR<User>(
    CURRENT_USER_KEY,
    () => userRepo.currentUser(),
    { ...DEFAULT_CONFIG, ...config },
  );
}

/** Imperative refresh — call after a profile edit to revalidate the cache. */
export function useRefreshCurrentUser() {
  const { mutate } = useSWRConfig();
  return () => mutate(CURRENT_USER_KEY);
}

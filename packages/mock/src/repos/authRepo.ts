import type { User } from '@jobmarket/types';
import { DEMO_USER_ID, USERS } from '../data/users';
import { delay } from '../lib/latency';
import { userRepo } from './userRepo';

// Auth is intentionally stubbed: we never authenticate against anything, we
// just return the demo user on success and persist nothing. Supabase Auth
// will fill the same shapes once it's wired in.

export interface LoginInput {
  email: string;
  password: string;
}

export interface SignupInput {
  email: string;
  password: string;
  fullName: string;
  locale?: User['locale'];
}

export interface AuthRepo {
  login(input: LoginInput): Promise<User>;
  signup(input: SignupInput): Promise<User>;
  logout(): Promise<void>;
  currentUser(): Promise<User | null>;
  updatePassword(currentPassword: string, nextPassword: string): Promise<void>;
}

let signedIn = true;

export const authRepo: AuthRepo = {
  async login({ email, password }) {
    if (!email || !password) throw new Error('Email et mot de passe requis');
    if (password.length < 4) throw new Error('Mot de passe trop court');
    const lower = email.toLowerCase();
    const match = USERS.find((u) => u.email.toLowerCase() === lower);
    signedIn = true;
    return delay(structuredClone(match ?? USERS.find((u) => u.id === DEMO_USER_ID)!));
  },

  async signup({ email, password, fullName, locale = 'fr' }) {
    if (!email || !password || !fullName) throw new Error('Tous les champs sont requis');
    if (password.length < 8) throw new Error('Mot de passe trop court (8 caractères minimum)');
    const user = await userRepo.currentUser();
    // Rewrite the seeded demo profile into a "brand-new user" so the
    // mandatory setup flow actually triggers in dev — otherwise the demo's
    // pre-filled country + onboarding marker leaks through and the middleware
    // gate never fires. Uses the mock-only `onboardingCompleted: false`
    // escape hatch (the real repo ignores it — see UpdateUserPatch docs).
    const patched = await userRepo.update(user.id, {
      fullName,
      profile: { country: null },
      onboardingCompleted: false,
    });
    patched.email = email;
    patched.locale = locale;
    signedIn = true;
    return delay(patched);
  },

  async logout() {
    signedIn = false;
    await delay(undefined, 40);
  },

  async currentUser() {
    if (!signedIn) return delay(null);
    return userRepo.currentUser();
  },

  async updatePassword(currentPassword, nextPassword) {
    if (!currentPassword) throw new Error('Mot de passe actuel requis');
    if (nextPassword.length < 8) throw new Error('Nouveau mot de passe trop court');
    await delay(undefined);
  },
};

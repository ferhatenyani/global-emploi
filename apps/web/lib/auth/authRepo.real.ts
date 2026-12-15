import type { User } from '@jobmarket/types';
import type { AuthRepo, LoginInput, SignupInput } from '@jobmarket/mock';
import { createClient } from '@/lib/supabase/client';
import { loadUserByAuthUser, shallowUserFromAuth } from '@/lib/repos/userRepo.real';

// Sentinel error the login UI can distinguish from a generic auth failure.
// Supabase only returns "Email not confirmed" *after* the password matches,
// so surfacing this specific case does not leak email-enumeration signal —
// the attacker already supplied the correct password for that account.
export class EmailNotConfirmedError extends Error {
  readonly code = 'EMAIL_NOT_CONFIRMED' as const;
  constructor(message = 'Veuillez confirmer votre email avant de vous connecter.') {
    super(message);
    this.name = 'EmailNotConfirmedError';
  }
}

// Supabase surfaces this state via either `error.code === 'email_not_confirmed'`
// (recent supabase-js) or a message match (older builds / GoTrue direct).
function isEmailNotConfirmed(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if ((error as { code?: string }).code === 'email_not_confirmed') return true;
  return typeof error.message === 'string' && /email\s*not\s*confirmed/i.test(error.message);
}

export const authRepo: AuthRepo = {
  async login({ email, password }: LoginInput): Promise<User> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (isEmailNotConfirmed(error)) throw new EmailNotConfirmedError();
    if (error || !data.user) throw new Error(error?.message ?? 'Échec de la connexion');
    // Defense-in-depth: even if the Supabase project has "Confirm email" off
    // or an auto-confirm hook, treat any user without email_confirmed_at as
    // unauthenticated. Sign the session back out so no half-authenticated
    // cookie survives.
    if (!data.user.email_confirmed_at) {
      await supabase.auth.signOut();
      throw new EmailNotConfirmedError();
    }
    return loadUserByAuthUser(supabase, data.user);
  },

  async signup({ email, password, fullName }: SignupInput): Promise<User> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Where the confirmation-email link sends the user. Must be in the
        // Supabase dashboard's redirect allowlist.
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { full_name: fullName },
      },
    });
    if (error || !data.user) throw new Error(error?.message ?? "Échec de l'inscription");

    // With "Confirm email = On", data.session is null until the user clicks
    // the email link, so we can't query `profiles` yet (RLS would reject the
    // anonymous read). Return a shallow User; full hydration happens on the
    // next currentUser() call after confirm + login.
    return shallowUserFromAuth(data.user, { email, fullName });
  },

  async logout(): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
  },

  async currentUser(): Promise<User | null> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    // Server-side confirmation gate. Closes the /check-email "J'ai confirmé"
    // bypass: that button trusts currentUser() to reflect real auth state,
    // but Supabase's session validity ≠ email confirmation. If a session
    // exists for an unconfirmed account (e.g. auto-confirm off but signUp
    // still emitted a session, or a stale/foreign session), sign it out
    // rather than surfacing it as an authenticated user.
    if (!data.user.email_confirmed_at) {
      await supabase.auth.signOut();
      return null;
    }
    return loadUserByAuthUser(supabase, data.user);
  },

  async updatePassword(currentPassword: string, nextPassword: string): Promise<void> {
    if (nextPassword.length < 8) throw new Error('Nouveau mot de passe trop court (8 caractères minimum)');
    const supabase = createClient();
    // Supabase's session alone is enough to change the password, but we
    // re-verify the current password as a UX guard against an attacker who
    // walks up to a logged-in screen. We do that by re-signing in with it.
    const { data: userData, error: userErr } = await supabase.auth.getUser();
    if (userErr || !userData.user?.email) throw new Error('Aucune session active');
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: userData.user.email,
      password: currentPassword,
    });
    if (signInErr) throw new Error('Mot de passe actuel incorrect');
    const { error } = await supabase.auth.updateUser({ password: nextPassword });
    if (error) throw new Error(error.message);
  },
};

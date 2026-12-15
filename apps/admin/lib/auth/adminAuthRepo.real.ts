import type { AdminUser } from '@jobmarket/types';
import type { AdminAuthRepo, AdminLoginInput } from '@jobmarket/mock';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';

function toAdmin(authUser: SupabaseUser, profile: { full_name: string | null; email: string | null; role: string }): AdminUser {
  return {
    id: authUser.id,
    email: profile.email ?? authUser.email ?? '',
    fullName: profile.full_name ?? '',
    avatarUrl: null,
    role: profile.role === 'admin' ? 'admin' : 'support',
    createdAt: authUser.created_at,
    lastLoginAt: authUser.last_sign_in_at ?? null,
    status: 'active',
  };
}

export class EmailNotConfirmedError extends Error {
  readonly code = 'EMAIL_NOT_CONFIRMED' as const;
  constructor(message = 'Veuillez confirmer votre email avant de vous connecter.') {
    super(message);
    this.name = 'EmailNotConfirmedError';
  }
}

function isEmailNotConfirmed(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if ((error as { code?: string }).code === 'email_not_confirmed') return true;
  return typeof error.message === 'string' && /email\s*not\s*confirmed/i.test(error.message);
}

export const adminAuthRepo: AdminAuthRepo = {
  async login({ email, password }: AdminLoginInput): Promise<AdminUser> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (isEmailNotConfirmed(error)) throw new EmailNotConfirmedError();
    if (error || !data.user) throw new Error(error?.message ?? 'Échec de la connexion');
    // Match the web app: unconfirmed accounts cannot authenticate, regardless
    // of Supabase project-level auto-confirm settings.
    if (!data.user.email_confirmed_at) {
      await supabase.auth.signOut();
      throw new EmailNotConfirmedError();
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('full_name, email, role')
      .eq('id', data.user.id)
      .maybeSingle();

    // Hard gate: only profiles.role = 'admin' may stay signed in to the admin app.
    // Any signed-in non-admin is signed back out before we throw.
    if (profileError || !profile || profile.role !== 'admin') {
      await supabase.auth.signOut();
      throw new Error("Accès refusé : ce compte n'est pas administrateur");
    }

    return toAdmin(data.user, profile);
  },

  async logout(): Promise<void> {
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
  },

  async currentAdmin(): Promise<AdminUser | null> {
    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return null;
    // Unconfirmed sessions do not count as signed-in for the admin app.
    if (!data.user.email_confirmed_at) {
      await supabase.auth.signOut();
      return null;
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('full_name, email, role')
      .eq('id', data.user.id)
      .maybeSingle();

    // Defensive: if the role was revoked while the session was live, treat
    // it as signed-out from the admin app's perspective.
    if (!profile || profile.role !== 'admin') return null;
    return toAdmin(data.user, profile);
  },
};

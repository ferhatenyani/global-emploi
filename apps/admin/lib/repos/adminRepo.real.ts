import type { AdminUser } from '@jobmarket/types';
import type { AdminRepo } from '@jobmarket/mock';
import { createClient } from '@/lib/supabase/client';

/**
 * Real adminRepo, extended with the role-mutation surface the mock doesn't
 * have. `setRole`/`promote`/`demote` wrap the SECURITY DEFINER RPC introduced
 * in supabase/migrations/0018_set_user_role.sql, which enforces is_admin()
 * server-side — a non-admin caller gets 42501 (insufficient_privilege).
 *
 * `list`/`byId` return administrators from public.profiles filtered on
 * role='admin'. The DB carries only 'user'|'admin' in profiles.role (0002),
 * so every DB-sourced admin surfaces as AdminRole='admin'; the mock's more
 * granular 'super_admin'|'support' distinction is a fixture concept only.
 */
export interface RealAdminRepo extends AdminRepo {
  setRole(userId: string, role: 'user' | 'admin'): Promise<void>;
  promote(userId: string): Promise<void>;
  demote(userId: string): Promise<void>;
}

// Row shape from public.profiles for the admin listing. Only the columns we
// need — RLS restricts admin reads to admins via is_admin() (0002).
interface AdminProfileRow {
  id: string;
  email: string | null;
  full_name: string | null;
  created_at: string;
  status: string | null;
}

function rowToAdmin(row: AdminProfileRow): AdminUser {
  return {
    id: row.id,
    email: row.email ?? '',
    fullName: row.full_name ?? row.email ?? row.id,
    avatarUrl: null,
    role: 'admin',
    createdAt: row.created_at,
    lastLoginAt: null, // profiles has no lastLogin column; add if/when needed.
    status: row.status === 'suspended' ? 'suspended' : 'active',
  };
}

export const adminRepo: RealAdminRepo = {
  async list(): Promise<AdminUser[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('id,email,full_name,created_at,status')
      .eq('role', 'admin')
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => rowToAdmin(r as AdminProfileRow));
  },

  async byId(id: string): Promise<AdminUser | null> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('id,email,full_name,created_at,status')
      .eq('id', id)
      .eq('role', 'admin')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? rowToAdmin(data as AdminProfileRow) : null;
  },

  async setRole(userId: string, role: 'user' | 'admin'): Promise<void> {
    const supabase = createClient();
    // Pass a source tag into admin_audit_log so a forensic reader can tell a
    // role change came from the admin UI (vs. a future Node handler / SQL
    // editor). IP + user-agent are not attachable from the browser — accepted:
    // the audit row still records action, target, before/after, auth.uid()
    // (via log_admin_event) and a timestamp. If we ever need IP/UA parity with
    // /api/users/[id]/status, promote this call to a Node route handler.
    const { error } = await supabase.rpc('set_user_role', {
      target_id: userId,
      new_role: role,
      p_metadata: { source: 'admin.adminRepo.setRole' },
    });
    if (error) {
      // 42501 = insufficient_privilege — the RPC's is_admin() guard tripped.
      // Surface a clear message so the UI can show "forbidden" instead of the
      // raw PG code.
      if (error.code === '42501') {
        throw new Error('Action refusée : seuls les administrateurs peuvent modifier les rôles.');
      }
      throw new Error(error.message);
    }
  },

  async promote(userId: string): Promise<void> {
    return this.setRole(userId, 'admin');
  },

  async demote(userId: string): Promise<void> {
    return this.setRole(userId, 'user');
  },
};

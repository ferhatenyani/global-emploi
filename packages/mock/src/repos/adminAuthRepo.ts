import type { AdminUser } from '@jobmarket/types';
import { ADMINS, DEMO_ADMIN_ID } from '../data/admins';
import { delay } from '../lib/latency';

export interface AdminLoginInput {
  email: string;
  password: string;
}

export interface AdminAuthRepo {
  login(input: AdminLoginInput): Promise<AdminUser>;
  logout(): Promise<void>;
  currentAdmin(): Promise<AdminUser | null>;
}

let signedIn = true;

export const adminAuthRepo: AdminAuthRepo = {
  async login({ email, password }) {
    if (!email || !password) throw new Error('Email et mot de passe requis');
    if (password.length < 4) throw new Error('Mot de passe trop court');
    const lower = email.toLowerCase();
    const match = ADMINS.find((a) => a.email.toLowerCase() === lower);
    if (match && match.status === 'suspended') {
      throw new Error('Ce compte est suspendu');
    }
    signedIn = true;
    return delay(structuredClone(match ?? ADMINS.find((a) => a.id === DEMO_ADMIN_ID)!));
  },

  async logout() {
    signedIn = false;
    await delay(undefined, 40);
  },

  async currentAdmin() {
    if (!signedIn) return delay(null);
    const admin = ADMINS.find((a) => a.id === DEMO_ADMIN_ID);
    return delay(admin ? structuredClone(admin) : null);
  },
};

export interface AdminRepo {
  list(): Promise<AdminUser[]>;
  byId(id: string): Promise<AdminUser | null>;
  /**
   * Real implementations wrap the `set_user_role` SECURITY DEFINER RPC.
   * Optional on the interface so the mock doesn't have to fake it.
   */
  setRole?(userId: string, role: 'user' | 'admin'): Promise<void>;
  promote?(userId: string): Promise<void>;
  demote?(userId: string): Promise<void>;
}

export const adminRepo: AdminRepo = {
  async list() {
    return delay(ADMINS.map((a) => structuredClone(a)));
  },
  async byId(id) {
    const a = ADMINS.find((x) => x.id === id);
    return delay(a ? structuredClone(a) : null);
  },
  async setRole() {
    throw new Error("Modification de rôle non disponible en mode mock.");
  },
  async promote() {
    throw new Error("Modification de rôle non disponible en mode mock.");
  },
  async demote() {
    throw new Error("Modification de rôle non disponible en mode mock.");
  },
};

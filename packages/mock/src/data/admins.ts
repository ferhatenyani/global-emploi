import type { AdminUser } from '@jobmarket/types';

export const ADMINS: AdminUser[] = [
  {
    id: 'a-001',
    email: 'admin@jobmarket.app',
    fullName: 'Admin Démo',
    avatarUrl: null,
    role: 'super_admin',
    createdAt: '2026-01-02T08:00:00.000Z',
    lastLoginAt: '2026-06-24T22:15:00.000Z',
    status: 'active',
  },
  {
    id: 'a-002',
    email: 'sofia.ben@jobmarket.app',
    fullName: 'Sofia Benali',
    avatarUrl: null,
    role: 'admin',
    createdAt: '2026-01-18T10:24:00.000Z',
    lastLoginAt: '2026-06-23T17:48:00.000Z',
    status: 'active',
  },
  {
    id: 'a-003',
    email: 'lucas.morel@jobmarket.app',
    fullName: 'Lucas Morel',
    avatarUrl: null,
    role: 'admin',
    createdAt: '2026-02-08T09:00:00.000Z',
    lastLoginAt: '2026-06-22T08:30:00.000Z',
    status: 'active',
  },
  {
    id: 'a-004',
    email: 'amel.khelifi@jobmarket.app',
    fullName: 'Amel Khelifi',
    avatarUrl: null,
    role: 'support',
    createdAt: '2026-03-12T14:00:00.000Z',
    lastLoginAt: '2026-06-25T07:42:00.000Z',
    status: 'active',
  },
  {
    id: 'a-005',
    email: 'nathan.dubois@jobmarket.app',
    fullName: 'Nathan Dubois',
    avatarUrl: null,
    role: 'support',
    createdAt: '2026-04-04T11:20:00.000Z',
    lastLoginAt: null,
    status: 'suspended',
  },
];

export const DEMO_ADMIN_ID = 'a-001';

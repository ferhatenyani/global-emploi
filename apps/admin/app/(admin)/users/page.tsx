import type { Metadata } from 'next';
import { AdminUsersClient } from './AdminUsersClient';

export const metadata: Metadata = {
  title: 'Utilisateurs',
  description:
    "Gestion des comptes : recherche, filtres, actions groupées, suspension et invitations d'utilisateurs.",
};

export default function AdminUsersPage() {
  return <AdminUsersClient />;
}

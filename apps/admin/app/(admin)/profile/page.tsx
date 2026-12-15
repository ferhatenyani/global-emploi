import type { Metadata } from 'next';
import { AdminProfileClient } from './AdminProfileClient';

export const metadata: Metadata = {
  title: 'Mon profil',
  description: "Réglages personnels de l'administrateur : informations, sécurité, préférences et équipe.",
};

export default function AdminProfilePage() {
  return <AdminProfileClient />;
}

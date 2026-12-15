import type { Metadata } from 'next';
import { UserDetailClient } from './UserDetailClient';

export const metadata: Metadata = {
  title: 'Détail utilisateur',
  description: "Profil utilisateur, préférences de notification, offres sauvegardées et journal d'activité.",
};

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <UserDetailClient userId={id} />;
}

import type { Metadata } from 'next';
import { AdminNotificationsClient } from './AdminNotificationsClient';

export const metadata: Metadata = {
  title: 'Notifications envoyées',
  description:
    "Historique de toutes les notifications email et WhatsApp envoyées aux utilisateurs : statut, contenu, journal de livraison et offres associées.",
};

export default function AdminNotificationsPage() {
  return <AdminNotificationsClient />;
}

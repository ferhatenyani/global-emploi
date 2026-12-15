import type { Metadata } from 'next';
import { AdminJobsClient } from './AdminJobsClient';

export const metadata: Metadata = {
  title: 'Offres ingérées',
  description:
    "Gérez le catalogue d'offres ingérées : recherche, filtres, expiration et exports. Visualisez la santé de l'agrégation sur les 9 sources connectées.",
};

export default function AdminJobsPage() {
  return <AdminJobsClient />;
}

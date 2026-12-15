import type { Metadata } from 'next';
import { AdminSourcesClient } from './AdminSourcesClient';

export const metadata: Metadata = {
  title: "Sources d'agrégation",
  description:
    "Supervisez la santé des 9 sources d'ingestion : statut, dernier run, erreurs, quotas et historique. Relancez ou mettez en pause une source en un clic.",
};

export default function AdminSourcesPage() {
  return <AdminSourcesClient />;
}

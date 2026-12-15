import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { JobsFeedView } from './jobs-feed-view';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://globalemploi.com';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  // TODO(seo): move these strings to messages/{locale}/jobs.json meta block
  // once product signs off on wording.
  const title =
    locale === 'en'
      ? 'Remote jobs — GlobalEmploi'
      : locale === 'ar'
        ? 'وظائف عن بُعد — GlobalEmploi'
        : 'Offres d’emploi remote — GlobalEmploi';
  const description =
    locale === 'en'
      ? 'Browse remote jobs open to your region and visa-sponsorship roles. Aggregated every 8h from public boards.'
      : locale === 'ar'
        ? 'تصفّح الوظائف عن بُعد المتاحة لمنطقتك والوظائف التي ترعى التأشيرة. تُجمَع كل 8 ساعات من لوحات عامة.'
        : 'Parcourez les offres remote ouvertes à votre région et les postes avec sponsoring de visa. Agrégées toutes les 8 heures depuis des boards publics.';

  const path = locale === 'fr' ? '/jobs' : `/${locale}/jobs`;
  const canonical = `${SITE_URL}${path}`;

  try {
    const t = await getTranslations({ locale, namespace: 'jobs.list' });
    // Reuse the localised page heading if it exists.
    const heading = t('title');
    return buildMetadata(`${heading} — GlobalEmploi`, description, canonical);
  } catch {
    return buildMetadata(title, description, canonical);
  }
}

function buildMetadata(title: string, description: string, canonical: string): Metadata {
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: 'GlobalEmploi',
      type: 'website',
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default function JobsFeedPage() {
  return <JobsFeedView />;
}

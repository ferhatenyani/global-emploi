import type { Metadata } from 'next';
import { JobDetailView } from './job-detail-view';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://globalemploi.com';

interface MetaJobRow {
  title: string;
  company: string | null;
  description: string | null;
}

// Inline stripper: src/util/html.ts lives outside the pnpm workspace and isn't
// re-exported by @jobmarket/types, so pulling it in would need a new workspace
// wire-up we don't want for a metadata-only concern. This mirrors the same
// contract for the couple hundred chars we need for a description.
function stripHtml(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJobForMeta(id: string): Promise<MetaJobRow | null> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !anon) return null;

  // Anon key + RLS: only active rows are readable, matching what the client
  // page can render. Filter on fingerprint (the id in the URL).
  const url =
    `${base}/rest/v1/jobs` +
    `?select=title,company,description` +
    `&fingerprint=eq.${encodeURIComponent(id)}` +
    `&limit=1`;

  try {
    const res = await fetch(url, {
      headers: {
        apikey: anon,
        Authorization: `Bearer ${anon}`,
        Accept: 'application/json',
      },
      next: { revalidate: 300 },
    });
    if (!res.ok) return null;
    const rows = (await res.json()) as MetaJobRow[];
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; locale: string }>;
}): Promise<Metadata> {
  const { id, locale } = await params;
  const job = await fetchJobForMeta(id);
  if (!job) return {};

  const companyPart = job.company ? ` — ${job.company}` : '';
  const title = `${job.title}${companyPart} · GlobalEmploi`;
  const plain = stripHtml(job.description);
  const description = plain.length > 160 ? `${plain.slice(0, 157)}…` : plain || job.title;

  const path = locale === 'fr' ? `/jobs/${id}` : `/${locale}/jobs/${id}`;
  const canonical = `${SITE_URL}${path}`;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: 'GlobalEmploi',
      type: 'article',
      locale,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  };
}

export default function JobDetailPage() {
  return <JobDetailView />;
}

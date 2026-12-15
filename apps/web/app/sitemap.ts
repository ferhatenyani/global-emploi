import type { MetadataRoute } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://globalemploi.com';

// Public marketing routes only. /jobs and /jobs/[id] are auth-gated (see
// middleware PROTECTED_PREFIXES) — crawlers get 302'd to /login, so emitting
// them here would only pollute Google Search Console with soft-404s. If the
// product ever flips jobs public, add a `fetchActiveJobs()` query + map here.
// Locale-prefixed variants use `as-needed` — fr is un-prefixed (defaultLocale),
// en/ar live under /en, /ar. Keep this mirrored to routing.locales.
const MARKETING_PATHS = ['/', '/a-propos'] as const;
const PREFIXED_LOCALES = ['en', 'ar'] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [];
  for (const p of MARKETING_PATHS) {
    entries.push({
      url: `${SITE_URL}${p}`,
      lastModified: now,
      changeFrequency: 'weekly',
      priority: p === '/' ? 1.0 : 0.8,
    });
    for (const loc of PREFIXED_LOCALES) {
      entries.push({
        url: `${SITE_URL}/${loc}${p === '/' ? '' : p}`,
        lastModified: now,
        changeFrequency: 'weekly',
        priority: p === '/' ? 0.9 : 0.7,
      });
    }
  }
  return entries;
}

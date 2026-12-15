import type { MetadataRoute } from 'next';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://globalemploi.com';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/api/',
          '/auth/',
          '/jobs',
          '/jobs/',
          '/saved',
          '/saved/',
          '/profile',
          '/profile/',
          '/settings',
          '/settings/',
          '/notifications',
          '/notifications/',
          '/onboarding',
          '/onboarding/',
          '/login',
          '/signup',
          '/forgot-password',
          '/check-email',
          '/reset-password',
        ],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}

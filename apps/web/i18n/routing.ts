import { defineRouting } from 'next-intl/routing';

// French is default and un-prefixed so every legacy URL (/jobs, /login,
// /a-propos, …) keeps working. English and Arabic live under /en/* and /ar/*.
export const routing = defineRouting({
  locales: ['fr', 'en', 'ar'] as const,
  defaultLocale: 'fr',
  localePrefix: 'as-needed',
  // Persist the visitor's choice so a Language switcher click sticks across
  // navigations without needing to re-detect from Accept-Language.
  localeCookie: {
    name: 'NEXT_LOCALE',
    maxAge: 60 * 60 * 24 * 365,
  },
});

export type Locale = (typeof routing.locales)[number];

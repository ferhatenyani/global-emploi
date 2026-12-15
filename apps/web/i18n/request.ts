import { getRequestConfig } from 'next-intl/server';
import { hasLocale } from 'next-intl';
import { routing } from './routing';

// Namespaces are split across per-domain JSON files (common, marketing, auth,
// jobs, account, errors) to keep files small and let parallel contributors
// avoid merge conflicts. They're merged into one flat object at request time,
// then keyed as `<namespace>.<key>` from components via useTranslations.
//
// If a namespace file doesn't yet exist for a locale, we silently skip it.
// That lets a new namespace ship in French first without breaking EN/AR
// rendering (they simply fall back to the key name).
const NAMESPACES = ['common', 'marketing', 'auth', 'jobs', 'account', 'errors'] as const;

async function loadNamespace(locale: string, ns: string) {
  try {
    return (await import(`../messages/${locale}/${ns}.json`)).default;
  } catch {
    return undefined;
  }
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  const parts = await Promise.all(NAMESPACES.map((ns) => loadNamespace(locale, ns)));
  const messages: Record<string, unknown> = {};
  NAMESPACES.forEach((ns, i) => {
    if (parts[i]) messages[ns] = parts[i];
  });

  return { locale, messages };
});

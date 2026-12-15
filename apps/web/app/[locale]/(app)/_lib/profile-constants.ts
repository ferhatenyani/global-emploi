/**
 * Shared constants for onboarding, profile, and notification settings.
 * Lives in the route group's _lib so it's not shipped as a primitive
 * but stays consistent across the three screens.
 *
 * All user-facing labels here are exposed via i18n translation keys — the
 * canonical values (`value`) stay as stable identifiers. Consumers resolve
 * the label via `useTranslations('account.profileFields.*')`.
 */
import type { ContractType, Language, ProfessionalDomain } from '@jobmarket/types';

export interface DomainCard {
  value: ProfessionalDomain;
  /** i18n key suffix under `account.profileFields.domains.<key>.label` */
  labelKey: ProfessionalDomain;
}

export const DOMAIN_CARDS: DomainCard[] = [
  { value: 'tech', labelKey: 'tech' },
  { value: 'design', labelKey: 'design' },
  { value: 'marketing', labelKey: 'marketing' },
  { value: 'sales', labelKey: 'sales' },
  { value: 'finance', labelKey: 'finance' },
  { value: 'healthcare', labelKey: 'healthcare' },
  { value: 'education', labelKey: 'education' },
  { value: 'logistics', labelKey: 'logistics' },
  { value: 'customer_service', labelKey: 'customer_service' },
  { value: 'hr', labelKey: 'hr' },
  { value: 'legal', labelKey: 'legal' },
  { value: 'other', labelKey: 'other' },
];

/**
 * Cities for the location multi-select. Ordered for the Algerian audience:
 * remote first (the product's primary use case), then Algerian cities, then
 * the main relocation destinations covered by our public sources (France,
 * Belgium, UK, Germany, Spain, Canada). Add countries here as sources grow.
 *
 * The strings themselves are canonical (French spelling — matches the
 * `desiredLocations` values persisted to the profile). The UI label is
 * translated separately via `account.profileFields.cities.<value>`.
 */
/**
 * Curated list of countries of residence — ISO 3166-1 alpha-2. Order is
 * audience-first (Maghreb → wider MENA/Africa → EU relocation → NA/UK), the
 * same reasoning as CITY_OPTIONS below. The DB accepts any ISO2 shape via the
 * `profiles_country_check` constraint (migration 0041); this list only bounds
 * what the setup and jobs UIs offer. Add codes here as sources grow.
 *
 * Labels are translated separately via `account.profileFields.countries.<code>`.
 */
export const COUNTRY_OPTIONS = [
  'DZ',
  'MA',
  'TN',
  'FR',
  'BE',
  'CH',
  'DE',
  'ES',
  'IT',
  'PT',
  'NL',
  'GB',
  'IE',
  'CA',
  'US',
  'AE',
  'SA',
  'QA',
  'EG',
  'SN',
  'CI',
  'ML',
] as const;

export type CountryOption = (typeof COUNTRY_OPTIONS)[number];

/**
 * Case-insensitive resolver: takes a raw string (URL param, form input) and
 * returns the canonical ISO2 code iff it matches the curated whitelist.
 * Prevents junk from leaking into the query and complements the DB CHECK.
 */
export function resolveCountry(input: string | null | undefined): CountryOption | null {
  if (!input) return null;
  const upper = input.trim().toUpperCase();
  return (COUNTRY_OPTIONS as readonly string[]).includes(upper)
    ? (upper as CountryOption)
    : null;
}

export const CITY_OPTIONS = [
  'Télétravail',
  'Alger',
  'Oran',
  'Constantine',
  'Annaba',
  'Sétif',
  'Paris',
  'Lyon',
  'Marseille',
  'Bruxelles',
  'Londres',
  'Berlin',
  'Madrid',
  'Montréal',
  'Toronto',
  'Autre',
] as const;

export type CityOption = (typeof CITY_OPTIONS)[number];

export interface LanguageOption {
  value: Language | 'es' | 'de' | 'ar';
  /** i18n key suffix under `account.profileFields.languages.<key>` */
  labelKey: Language | 'es' | 'de' | 'ar';
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { value: 'fr', labelKey: 'fr' },
  { value: 'en', labelKey: 'en' },
  { value: 'es', labelKey: 'es' },
  { value: 'de', labelKey: 'de' },
  { value: 'ar', labelKey: 'ar' },
];

export interface ContractChoice {
  /** Canonical ContractType when there is a 1:1 mapping; null for combined chips. */
  value: ContractType | 'alternance';
  /** i18n key suffix under `account.profileFields.contracts.<key>` */
  labelKey: ContractType | 'alternance';
}

/**
 * UI chips for desired contract types. We expose stable enum values and defer
 * their user-facing label to the translation layer.
 */
export const CONTRACT_CHOICES: ContractChoice[] = [
  { value: 'full_time', labelKey: 'full_time' },
  { value: 'part_time', labelKey: 'part_time' },
  { value: 'contract', labelKey: 'contract' },
  { value: 'alternance', labelKey: 'alternance' },
  { value: 'temporary', labelKey: 'temporary' },
  { value: 'other', labelKey: 'other' },
];

/** Map UI contract values back to the canonical ContractType the backend expects. */
export function uiContractToCanonical(value: ContractChoice['value']): ContractType {
  if (value === 'alternance') return 'internship';
  return value;
}

export function canonicalToUiContract(value: ContractType): ContractChoice['value'] {
  if (value === 'internship') return 'alternance';
  return value;
}

export type AvailabilityValue = 'immediate' | 'one_month' | 'three_months' | 'no_rush';

export const AVAILABILITY_OPTIONS: { value: AvailabilityValue; labelKey: AvailabilityValue }[] = [
  { value: 'immediate', labelKey: 'immediate' },
  { value: 'one_month', labelKey: 'one_month' },
  { value: 'three_months', labelKey: 'three_months' },
  { value: 'no_rush', labelKey: 'no_rush' },
];

/**
 * Format a salary in EUR/year using the caller's locale.
 * Consumers should pass the locale from `useLocale()` (client) or the request
 * locale (server) — defaulting to `fr-FR` preserves the historical behavior.
 */
export function formatSalary(n: number, locale: string = 'fr-FR'): string {
  return `${n.toLocaleString(locale)} €`;
}

import type {
  NotificationPreferences,
  ProfessionalDomain,
  User,
  UserProfile,
} from '@jobmarket/types';
import { JOBS } from './jobs';
import { makeRng } from '../lib/prng';

const FR_FIRST_NAMES = ['Yanis', 'Sofia', 'Lucas', 'Emma', 'Hugo', 'Léa', 'Adam', 'Inès', 'Nathan', 'Camille', 'Mohamed', 'Sarah', 'Mehdi', 'Amel', 'Karim', 'Nadia', 'Yasmine', 'Anaïs', 'Théo', 'Manon', 'Selma', 'Rayan'];
const FR_LAST_NAMES = ['Martin', 'Bernard', 'Dubois', 'Petit', 'Robert', 'Richard', 'Moreau', 'Laurent', 'Mercier', 'Garcia', 'Benali', 'Hadj', 'El Amrani', 'Boukhari', 'Belkacem', 'Chaouch', 'Khelifi'];
const EN_FIRST_NAMES = ['Alex', 'Jordan', 'Taylor', 'Sam', 'Riley', 'Casey', 'Morgan', 'Chris', 'Pat', 'Quinn', 'Avery', 'Hayden'];
const EN_LAST_NAMES = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Lee', 'Walker', 'Allen'];

const DOMAINS: ProfessionalDomain[] = [
  'tech',
  'tech',
  'tech',
  'tech',
  'marketing',
  'design',
  'design',
  'sales',
  'finance',
  'healthcare',
  'education',
  'logistics',
  'customer_service',
  'hr',
  'legal',
  'other',
];

const HEADLINES_BY_DOMAIN: Record<ProfessionalDomain, string[]> = {
  tech: ['Senior Frontend Engineer', 'Backend developer · Go / TypeScript', 'DevOps & Cloud · AWS / GCP', 'Mobile engineer · React Native / iOS'],
  marketing: ['Growth marketer B2B SaaS', 'Brand & content lead', 'SEO / Lifecycle marketing'],
  design: ['Product designer · systèmes & expérience', 'Brand designer freelance', 'UX researcher'],
  sales: ['Account Executive mid-market', 'SDR · outbound tech', 'Customer Success Manager'],
  finance: ['Contrôleur de gestion industrie', 'Analyste financier scale-up', 'Comptable général multi-entités'],
  healthcare: ['Infirmier(ère) DE — bloc opératoire', 'Médecin généraliste — installation libérale'],
  education: ['Formateur en informatique adultes', 'Professeur(e) des écoles — élémentaire'],
  logistics: ['Magasinier cariste polyvalent', 'Responsable logistique e-commerce'],
  customer_service: ['Conseiller(ère) clientèle bilingue', 'Customer Support Lead — SaaS'],
  hr: ['Chargé(e) de recrutement tech', 'HRBP scale-up internationale'],
  legal: ['Juriste droit des sociétés', 'Compliance & RGPD lead'],
  other: ['Chef(fe) de projet polyvalent(e)'],
};

const SKILL_POOL_BY_DOMAIN: Record<ProfessionalDomain, string[]> = {
  tech: ['TypeScript', 'React', 'Next.js', 'Node.js', 'Python', 'Go', 'Rust', 'PostgreSQL', 'Kubernetes', 'AWS', 'GCP', 'Docker', 'GraphQL', 'Terraform', 'Vue.js'],
  marketing: ['SEO', 'SEA', 'Marketing automation', 'HubSpot', 'Marketo', 'Content', 'Brand', 'Analytics', 'GA4', 'Lifecycle'],
  design: ['Figma', 'Design systems', 'UX research', 'Prototypage', 'Illustration', 'Accessibilité', 'Branding'],
  sales: ['Prospection', 'Salesforce', 'Hubspot CRM', 'Négociation', 'Closing', 'Account management'],
  finance: ['Reporting', 'Consolidation', 'IFRS', 'Power BI', 'Sage', 'Cegid', 'Modélisation', 'P&L'],
  healthcare: ['Bloc opératoire', 'Urgences', 'Pédiatrie', 'Gériatrie', 'Soins ambulatoires'],
  education: ['Pédagogie', 'Formation adultes', 'E-learning', 'Évaluation', 'Programmes'],
  logistics: ['CACES 1/3/5', 'Préparation de commandes', 'Réception', 'Inventaire', 'Excel'],
  customer_service: ['Zendesk', 'Intercom', 'Anglais courant', 'Espagnol', 'Gestion conflits'],
  hr: ['Recrutement', 'SIRH', 'Paie', 'Droit du travail', 'Onboarding'],
  legal: ['Droit des sociétés', 'Droit social', 'Contrats commerciaux', 'RGPD', 'Compliance'],
  other: ['Gestion de projet', 'Communication', 'Anglais professionnel'],
};

interface Builder {
  rng: ReturnType<typeof makeRng>;
}

function buildName(b: Builder, locale: 'fr' | 'en'): string {
  if (locale === 'fr') return `${b.rng.pick(FR_FIRST_NAMES)} ${b.rng.pick(FR_LAST_NAMES)}`;
  return `${b.rng.pick(EN_FIRST_NAMES)} ${b.rng.pick(EN_LAST_NAMES)}`;
}

function buildEmail(name: string, i: number): string {
  const normalized = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return `${normalized}${i % 10}@example.com`;
}

function buildProfile(b: Builder, domain: ProfessionalDomain): UserProfile {
  const headline = b.rng.pick(HEADLINES_BY_DOMAIN[domain] ?? ['Professionnel en reconversion']);
  const skills = b.rng.pickN(SKILL_POOL_BY_DOMAIN[domain] ?? [], 3 + b.rng.int(0, 4));
  const wantsRemote = b.rng.chance(0.55);
  const baseSalary = domain === 'tech' ? 45000 : domain === 'finance' ? 38000 : domain === 'healthcare' ? 28000 : 30000;

  return {
    headline,
    bio:
      b.rng.chance(0.35)
        ? "Passionné(e) par les produits à fort impact. Curieux(se), pragmatique et orienté(e) collectif. Toujours en quête d'apprentissage continu."
        : null,
    domain,
    yearsExperience: b.rng.int(1, 18),
    skills,
    desiredContractTypes: b.rng.chance(0.7) ? ['full_time'] : ['full_time', 'contract'],
    desiredRemote: wantsRemote ? ['remote', 'hybrid'] : ['hybrid', 'on_site'],
    desiredLocations: wantsRemote ? [] : b.rng.pickN(['Paris', 'Lyon', 'Bordeaux', 'Toulouse', 'Marseille', 'Nantes', 'Alger'], 1 + b.rng.int(0, 2)),
    desiredSalaryMin: baseSalary + b.rng.int(0, 25) * 1000,
    desiredSalaryCurrency: 'EUR',
    cvUrl: b.rng.chance(0.4) ? `https://files.example.com/cv-${b.rng.int(1000, 9999)}.pdf` : null,
    phoneE164: b.rng.chance(0.6) ? `+33${6 + b.rng.int(0, 1)}${b.rng.int(10000000, 99999999)}` : null,
    country: b.rng.pick(['DZ', 'DZ', 'DZ', 'FR', 'FR', 'MA', 'TN', 'CA', 'BE'] as const),
  };
}

function buildPrefs(b: Builder, domain: ProfessionalDomain, locale: 'fr' | 'en'): NotificationPreferences {
  return {
    email: true,
    whatsapp: b.rng.chance(0.55),
    frequency: b.rng.pick(['instant', 'daily', 'weekly'] as const),
    domains: [domain],
    preferredLanguages: locale === 'fr' ? (b.rng.chance(0.4) ? ['fr', 'en'] : ['fr']) : ['en'],
    quietHoursStart: b.rng.chance(0.4) ? '22:00' : null,
    quietHoursEnd: b.rng.chance(0.4) ? '08:00' : null,
  };
}

export function buildUsers(seed = 23): User[] {
  const rng = makeRng(seed);
  const b: Builder = { rng };
  const total = 50;
  const users: User[] = [];

  const jobIds = JOBS.map((j) => j.fingerprint);

  // First user is a stable demo we keep for `currentUser()` previews.
  const demo: User = {
    id: 'demo-user',
    email: 'demo@jobmarket.app',
    fullName: 'Yanis Demo',
    avatarUrl: null,
    locale: 'fr',
    createdAt: new Date(Date.parse('2026-01-15T08:00:00.000Z')).toISOString(),
    lastLoginAt: new Date(Date.parse('2026-06-24T18:30:00.000Z')).toISOString(),
    status: 'active',
    onboardingCompletedAt: new Date(Date.parse('2026-01-15T08:05:00.000Z')).toISOString(),
    profile: buildProfile(b, 'tech'),
    notifications: buildPrefs(b, 'tech', 'fr'),
    savedJobIds: rng.pickN(jobIds, 6),
  };
  users.push(demo);

  for (let i = 1; i < total; i++) {
    const locale: 'fr' | 'en' = rng.chance(0.7) ? 'fr' : 'en';
    const fullName = buildName(b, locale);
    const domain = rng.pick(DOMAINS);
    const createdAt = new Date(
      Date.parse('2026-01-01T00:00:00.000Z') + rng.int(0, 175 * 24 * 60 * 60 * 1000),
    ).toISOString();
    const lastLoginAt = rng.chance(0.85)
      ? new Date(Date.parse(createdAt) + rng.int(1, 175 * 24 * 60 * 60 * 1000)).toISOString()
      : null;

    users.push({
      id: `u-${(i + 1).toString().padStart(4, '0')}`,
      email: buildEmail(fullName, i),
      fullName,
      avatarUrl: null,
      locale,
      createdAt,
      lastLoginAt,
      status: rng.chance(0.92) ? 'active' : rng.chance(0.5) ? 'pending' : 'suspended',
      // Most seeded users are already onboarded; a small slice stays pending
      // so admin views have a mix and the middleware gate is exercised end-to-end
      // when logging in as one of them via the mock authRepo.
      onboardingCompletedAt: rng.chance(0.9)
        ? new Date(Date.parse(createdAt) + rng.int(60_000, 5 * 60_000)).toISOString()
        : null,
      profile: buildProfile(b, domain),
      notifications: buildPrefs(b, domain, locale),
      savedJobIds: rng.pickN(jobIds, rng.int(0, 8)),
    });
  }

  return users;
}

export const USERS: User[] = buildUsers();
export const DEMO_USER_ID = 'demo-user';

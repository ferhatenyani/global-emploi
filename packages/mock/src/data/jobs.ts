import type { CanonicalJob, ContractType, RemoteType, SourceName, StoredJob } from '@jobmarket/types';
import { fingerprintFor } from '../lib/fingerprint';
import { makeRng } from '../lib/prng';

// Job-generation tables: realistic role/company/location data tuned to the
// platform's primary markets (FR/Algeria + remote). The bilingual split is
// roughly 50/50 because the cahier targets French speakers but the remote
// boards (Remotive, RemoteOK, Himalayas, Arbeitnow) are English-heavy.

interface RoleSeed {
  titleFr: string;
  titleEn: string;
  category: string;
  /** Realistic annual salary band in EUR (yearly). Adjusted for hourly cases. */
  salaryEur: [number, number];
}

const ROLES: RoleSeed[] = [
  { titleFr: 'Développeur Frontend Senior', titleEn: 'Senior Frontend Engineer', category: 'Engineering', salaryEur: [55000, 80000] },
  { titleFr: 'Développeur Backend Node.js', titleEn: 'Backend Engineer (Node.js)', category: 'Engineering', salaryEur: [50000, 78000] },
  { titleFr: 'Développeur Fullstack', titleEn: 'Fullstack Developer', category: 'Engineering', salaryEur: [48000, 72000] },
  { titleFr: 'Ingénieur DevOps', titleEn: 'DevOps Engineer', category: 'Engineering', salaryEur: [55000, 85000] },
  { titleFr: 'Ingénieur SRE', titleEn: 'Site Reliability Engineer', category: 'Engineering', salaryEur: [60000, 95000] },
  { titleFr: 'Data Engineer', titleEn: 'Data Engineer', category: 'Data', salaryEur: [55000, 85000] },
  { titleFr: 'Data Scientist', titleEn: 'Data Scientist', category: 'Data', salaryEur: [50000, 80000] },
  { titleFr: 'Machine Learning Engineer', titleEn: 'Machine Learning Engineer', category: 'Data', salaryEur: [65000, 110000] },
  { titleFr: 'Product Manager', titleEn: 'Product Manager', category: 'Product', salaryEur: [55000, 90000] },
  { titleFr: 'Designer UX/UI', titleEn: 'Product Designer', category: 'Design', salaryEur: [42000, 72000] },
  { titleFr: 'Graphiste', titleEn: 'Visual Designer', category: 'Design', salaryEur: [30000, 48000] },
  { titleFr: 'Chef de produit marketing', titleEn: 'Marketing Manager', category: 'Marketing', salaryEur: [40000, 65000] },
  { titleFr: 'Responsable Marketing Digital', titleEn: 'Growth Marketing Lead', category: 'Marketing', salaryEur: [45000, 75000] },
  { titleFr: 'Chargé(e) de communication', titleEn: 'Communications Specialist', category: 'Marketing', salaryEur: [30000, 45000] },
  { titleFr: 'Commercial B2B', titleEn: 'Account Executive (B2B)', category: 'Sales', salaryEur: [38000, 68000] },
  { titleFr: 'Customer Success Manager', titleEn: 'Customer Success Manager', category: 'Sales', salaryEur: [40000, 65000] },
  { titleFr: 'Conseiller(ère) clientèle', titleEn: 'Customer Support Specialist', category: 'Support', salaryEur: [26000, 36000] },
  { titleFr: 'Comptable', titleEn: 'Accountant', category: 'Finance', salaryEur: [32000, 50000] },
  { titleFr: 'Contrôleur de gestion', titleEn: 'Financial Controller', category: 'Finance', salaryEur: [45000, 70000] },
  { titleFr: 'Responsable RH', titleEn: 'HR Manager', category: 'HR', salaryEur: [40000, 65000] },
  { titleFr: 'Recruteur tech', titleEn: 'Technical Recruiter', category: 'HR', salaryEur: [38000, 58000] },
  { titleFr: 'Infirmier(ère) DE', titleEn: 'Registered Nurse', category: 'Healthcare', salaryEur: [28000, 42000] },
  { titleFr: 'Médecin généraliste', titleEn: 'General Practitioner', category: 'Healthcare', salaryEur: [60000, 110000] },
  { titleFr: 'Professeur(e) des écoles', titleEn: 'Primary School Teacher', category: 'Education', salaryEur: [27000, 38000] },
  { titleFr: 'Formateur en informatique', titleEn: 'IT Trainer', category: 'Education', salaryEur: [32000, 48000] },
  { titleFr: 'Chauffeur poids lourd', titleEn: 'HGV Driver', category: 'Logistics', salaryEur: [26000, 36000] },
  { titleFr: 'Magasinier cariste', titleEn: 'Warehouse Operative', category: 'Logistics', salaryEur: [22000, 30000] },
  { titleFr: 'Juriste droit des affaires', titleEn: 'Corporate Counsel', category: 'Legal', salaryEur: [45000, 80000] },
  { titleFr: 'Chef de chantier BTP', titleEn: 'Construction Site Manager', category: 'Construction', salaryEur: [38000, 58000] },
  { titleFr: 'Chef de cuisine', titleEn: 'Head Chef', category: 'Hospitality', salaryEur: [32000, 48000] },
  { titleFr: 'Architecte logiciel', titleEn: 'Software Architect', category: 'Engineering', salaryEur: [70000, 120000] },
  { titleFr: 'Développeur mobile iOS', titleEn: 'iOS Engineer', category: 'Engineering', salaryEur: [55000, 88000] },
  { titleFr: 'Développeur mobile Android', titleEn: 'Android Engineer', category: 'Engineering', salaryEur: [55000, 88000] },
  { titleFr: 'Ingénieur QA', titleEn: 'QA Engineer', category: 'Engineering', salaryEur: [42000, 62000] },
  { titleFr: 'Analyste cybersécurité', titleEn: 'Security Analyst', category: 'Security', salaryEur: [50000, 80000] },
  { titleFr: 'Ingénieur cloud AWS', titleEn: 'Cloud Engineer (AWS)', category: 'Engineering', salaryEur: [60000, 92000] },
];

interface CompanySeed {
  name: string;
  market: 'fr' | 'intl';
  hqCountry: string;
}

const COMPANIES: CompanySeed[] = [
  { name: 'Capgemini', market: 'fr', hqCountry: 'FR' },
  { name: 'Decathlon', market: 'fr', hqCountry: 'FR' },
  { name: 'Doctolib', market: 'fr', hqCountry: 'FR' },
  { name: 'BlaBlaCar', market: 'fr', hqCountry: 'FR' },
  { name: 'Veepee', market: 'fr', hqCountry: 'FR' },
  { name: 'Back Market', market: 'fr', hqCountry: 'FR' },
  { name: 'OVHcloud', market: 'fr', hqCountry: 'FR' },
  { name: 'Air Liquide', market: 'fr', hqCountry: 'FR' },
  { name: 'Sopra Steria', market: 'fr', hqCountry: 'FR' },
  { name: 'Thales', market: 'fr', hqCountry: 'FR' },
  { name: 'Orange', market: 'fr', hqCountry: 'FR' },
  { name: 'Carrefour', market: 'fr', hqCountry: 'FR' },
  { name: 'La Poste', market: 'fr', hqCountry: 'FR' },
  { name: 'BNP Paribas', market: 'fr', hqCountry: 'FR' },
  { name: 'Société Générale', market: 'fr', hqCountry: 'FR' },
  { name: 'Atos', market: 'fr', hqCountry: 'FR' },
  { name: 'Dassault Systèmes', market: 'fr', hqCountry: 'FR' },
  { name: 'Renault Group', market: 'fr', hqCountry: 'FR' },
  { name: 'TotalEnergies', market: 'fr', hqCountry: 'FR' },
  { name: 'Pernod Ricard', market: 'fr', hqCountry: 'FR' },
  { name: 'L\'Oréal', market: 'fr', hqCountry: 'FR' },
  { name: 'Datadog', market: 'intl', hqCountry: 'US' },
  { name: 'Stripe', market: 'intl', hqCountry: 'US' },
  { name: 'Shopify', market: 'intl', hqCountry: 'CA' },
  { name: 'Linear', market: 'intl', hqCountry: 'US' },
  { name: 'Vercel', market: 'intl', hqCountry: 'US' },
  { name: 'GitLab', market: 'intl', hqCountry: 'US' },
  { name: 'HashiCorp', market: 'intl', hqCountry: 'US' },
  { name: 'Atlassian', market: 'intl', hqCountry: 'AU' },
  { name: 'Notion', market: 'intl', hqCountry: 'US' },
  { name: 'Figma', market: 'intl', hqCountry: 'US' },
  { name: 'Cloudflare', market: 'intl', hqCountry: 'US' },
  { name: 'Snowflake', market: 'intl', hqCountry: 'US' },
  { name: 'Spotify', market: 'intl', hqCountry: 'SE' },
  { name: 'Klarna', market: 'intl', hqCountry: 'SE' },
  { name: 'N26', market: 'intl', hqCountry: 'DE' },
  { name: 'Zalando', market: 'intl', hqCountry: 'DE' },
  { name: 'Personio', market: 'intl', hqCountry: 'DE' },
  { name: 'Revolut', market: 'intl', hqCountry: 'GB' },
  { name: 'Monzo', market: 'intl', hqCountry: 'GB' },
  { name: 'Wise', market: 'intl', hqCountry: 'GB' },
  { name: 'Deliveroo', market: 'intl', hqCountry: 'GB' },
  { name: 'Shopify Canada', market: 'intl', hqCountry: 'CA' },
  { name: 'Lightspeed Commerce', market: 'intl', hqCountry: 'CA' },
  { name: 'Hopper', market: 'intl', hqCountry: 'CA' },
];

interface LocationSeed {
  city: string;
  region: string;
  country: string;
  lat: number;
  lng: number;
  currency: string;
  /** Country adjustment multiplier vs. EUR baseline. */
  multiplier: number;
}

const LOCATIONS: LocationSeed[] = [
  { city: 'Paris', region: 'Île-de-France', country: 'FR', lat: 48.8566, lng: 2.3522, currency: 'EUR', multiplier: 1.05 },
  { city: 'Lyon', region: 'Auvergne-Rhône-Alpes', country: 'FR', lat: 45.764, lng: 4.8357, currency: 'EUR', multiplier: 0.92 },
  { city: 'Marseille', region: 'Provence-Alpes-Côte d\'Azur', country: 'FR', lat: 43.2965, lng: 5.3698, currency: 'EUR', multiplier: 0.9 },
  { city: 'Toulouse', region: 'Occitanie', country: 'FR', lat: 43.6047, lng: 1.4442, currency: 'EUR', multiplier: 0.93 },
  { city: 'Bordeaux', region: 'Nouvelle-Aquitaine', country: 'FR', lat: 44.8378, lng: -0.5792, currency: 'EUR', multiplier: 0.93 },
  { city: 'Nantes', region: 'Pays de la Loire', country: 'FR', lat: 47.2184, lng: -1.5536, currency: 'EUR', multiplier: 0.92 },
  { city: 'Lille', region: 'Hauts-de-France', country: 'FR', lat: 50.6292, lng: 3.0573, currency: 'EUR', multiplier: 0.9 },
  { city: 'Strasbourg', region: 'Grand Est', country: 'FR', lat: 48.5734, lng: 7.7521, currency: 'EUR', multiplier: 0.92 },
  { city: 'Rennes', region: 'Bretagne', country: 'FR', lat: 48.1173, lng: -1.6778, currency: 'EUR', multiplier: 0.9 },
  { city: 'Nice', region: 'Provence-Alpes-Côte d\'Azur', country: 'FR', lat: 43.7102, lng: 7.262, currency: 'EUR', multiplier: 0.95 },
  { city: 'London', region: 'Greater London', country: 'GB', lat: 51.5074, lng: -0.1278, currency: 'GBP', multiplier: 1.15 },
  { city: 'Manchester', region: 'North West', country: 'GB', lat: 53.4808, lng: -2.2426, currency: 'GBP', multiplier: 0.95 },
  { city: 'Berlin', region: 'Berlin', country: 'DE', lat: 52.52, lng: 13.405, currency: 'EUR', multiplier: 1.02 },
  { city: 'Munich', region: 'Bavaria', country: 'DE', lat: 48.1351, lng: 11.582, currency: 'EUR', multiplier: 1.1 },
  { city: 'Amsterdam', region: 'North Holland', country: 'NL', lat: 52.3676, lng: 4.9041, currency: 'EUR', multiplier: 1.08 },
  { city: 'Madrid', region: 'Comunidad de Madrid', country: 'ES', lat: 40.4168, lng: -3.7038, currency: 'EUR', multiplier: 0.88 },
  { city: 'Barcelona', region: 'Catalonia', country: 'ES', lat: 41.3851, lng: 2.1734, currency: 'EUR', multiplier: 0.9 },
  { city: 'Toronto', region: 'Ontario', country: 'CA', lat: 43.6532, lng: -79.3832, currency: 'CAD', multiplier: 1.0 },
  { city: 'Montreal', region: 'Quebec', country: 'CA', lat: 45.5017, lng: -73.5673, currency: 'CAD', multiplier: 0.92 },
  { city: 'Vancouver', region: 'British Columbia', country: 'CA', lat: 49.2827, lng: -123.1207, currency: 'CAD', multiplier: 1.0 },
  { city: 'New York', region: 'New York', country: 'US', lat: 40.7128, lng: -74.006, currency: 'USD', multiplier: 1.4 },
  { city: 'San Francisco', region: 'California', country: 'US', lat: 37.7749, lng: -122.4194, currency: 'USD', multiplier: 1.55 },
  { city: 'Austin', region: 'Texas', country: 'US', lat: 30.2672, lng: -97.7431, currency: 'USD', multiplier: 1.25 },
  { city: 'Alger', region: 'Alger', country: 'DZ', lat: 36.7538, lng: 3.0588, currency: 'EUR', multiplier: 0.45 },
];

// Distribution targets, 200 jobs total. Weighted like the live board, where the
// curated ATS source carries the bulk of the inventory and the remote boards
// contribute a long tail.
const SOURCE_DISTRIBUTION: Record<SourceName, number> = {
  job_bank: 8,
  jobicy: 20,
  himalayas: 30,
  arbeitnow: 12,
  remotive: 15,
  remoteok: 25,
  ats: 90,
};

const CONTRACT_TYPES: ContractType[] = ['full_time', 'part_time', 'contract', 'internship', 'temporary', 'other'];
// Weighted: most jobs are full-time, but every type is represented.
const CONTRACT_WEIGHTS: Record<ContractType, number> = {
  full_time: 12,
  part_time: 2,
  contract: 4,
  internship: 1,
  temporary: 2,
  other: 1,
};

const REMOTE_TYPES: (RemoteType | null)[] = ['remote', 'hybrid', 'on_site', null];
const REMOTE_WEIGHTS: Record<string, number> = { remote: 5, hybrid: 4, on_site: 6, null: 1 };

const DESCRIPTION_BLOCKS_FR = [
  "Nous recherchons un talent passionné pour rejoindre une équipe à taille humaine et participer à la conception de produits utilisés au quotidien par des millions de personnes. Vous travaillerez en étroite collaboration avec les équipes produit, design et data pour livrer des fonctionnalités à fort impact.",
  "Vous êtes autonome, curieux(se) et avez envie de contribuer à un environnement où l'excellence technique et la qualité d'expérience utilisateur sont au cœur des préoccupations. Une bonne capacité de communication et un goût pour le travail en équipe sont essentiels.",
  "Le poste est basé dans nos locaux modernes, avec un fonctionnement hybride : 2 à 3 jours de télétravail par semaine, mutuelle prise en charge à 80 %, tickets-restaurant, 9 jours de RTT et un budget formation annuel. Nous valorisons l'équilibre vie pro / vie perso et la diversité des profils.",
  "Le processus de recrutement comprend un échange RH, un entretien technique avec deux personnes de l'équipe, puis une rencontre avec le manager. Réponse sous 10 jours ouvrés maximum.",
];

const DESCRIPTION_BLOCKS_EN = [
  "We are looking for a passionate engineer to join a tight-knit team and help shape products used daily by millions of people. You'll work closely with product, design and data partners to ship high-impact features end to end.",
  "You enjoy taking ownership of complex problems, can break them down with peers and communicate clearly across functions. We value pragmatism, code quality and a strong product mindset over silver-bullet technologies.",
  "We offer competitive compensation including equity, generous PTO, fully remote-friendly working with quarterly in-person off-sites, learning budget, a yearly home-office stipend, and a parental leave that goes far beyond statutory minimums.",
  "Our hiring loop is intentionally short: initial chat, a pair-programming session with one of our engineers, a system design discussion, and a final value-fit conversation with a co-founder. Expect feedback within a week at every step.",
];

const TECH_SKILLS_HINT = ['TypeScript', 'React', 'Next.js', 'PostgreSQL', 'Kubernetes', 'AWS', 'GCP', 'Python', 'Go', 'Rust'];

function weightedPick<T extends string>(rng: ReturnType<typeof makeRng>, weights: Record<T, number>): T {
  const entries = Object.entries(weights) as [T, number][];
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let pick = rng.next() * total;
  for (const [key, weight] of entries) {
    pick -= weight;
    if (pick <= 0) return key;
  }
  return entries[entries.length - 1]![0];
}

function pickRemote(rng: ReturnType<typeof makeRng>): RemoteType | null {
  const key = weightedPick(rng, REMOTE_WEIGHTS as Record<string, number>);
  if (key === 'null') return null;
  return key as RemoteType;
}

function pickContract(rng: ReturnType<typeof makeRng>): ContractType {
  return weightedPick(rng, CONTRACT_WEIGHTS);
}

function buildDescription(rng: ReturnType<typeof makeRng>, role: RoleSeed, company: CompanySeed, language: 'fr' | 'en'): string {
  const blocks = language === 'fr' ? DESCRIPTION_BLOCKS_FR : DESCRIPTION_BLOCKS_EN;
  const skills = rng.pickN(TECH_SKILLS_HINT, 3 + rng.int(0, 2));
  const intro =
    language === 'fr'
      ? `${company.name} recrute un(e) ${role.titleFr} pour renforcer l'équipe ${role.category}. Stack : ${skills.join(', ')}.`
      : `${company.name} is hiring a ${role.titleEn} on the ${role.category} team. Stack: ${skills.join(', ')}.`;
  const body = rng.pickN(blocks, 3).join('\n\n');
  return `${intro}\n\n${body}`;
}

function postedDate(rng: ReturnType<typeof makeRng>, nowMs: number): string {
  // Skew toward recent dates: most jobs are 0-14 days old.
  const daysAgo = Math.floor(Math.pow(rng.next(), 1.5) * 30);
  const ts = nowMs - daysAgo * 24 * 60 * 60 * 1000 - rng.int(0, 23) * 60 * 60 * 1000;
  return new Date(ts).toISOString();
}

function urlFor(source: SourceName, externalId: string): string {
  switch (source) {
    case 'job_bank':
      return `https://www.jobbank.gc.ca/jobsearch/jobposting/${externalId}`;
    case 'jobicy':
      return `https://jobicy.com/jobs/${externalId}`;
    case 'himalayas':
      return `https://himalayas.app/jobs/${externalId}`;
    case 'arbeitnow':
      return `https://www.arbeitnow.com/jobs/${externalId}`;
    case 'remotive':
      return `https://remotive.com/remote-jobs/${externalId}`;
    case 'remoteok':
      return `https://remoteok.com/remote-jobs/${externalId}`;
    case 'ats':
      return `https://boards.greenhouse.io/jobs/${externalId}`;
  }
}

function buildJob(rng: ReturnType<typeof makeRng>, source: SourceName, idx: number, nowMs: number): StoredJob {
  const role = rng.pick(ROLES);
  const remoteSourcesPreferIntl = source === 'remoteok' || source === 'remotive' || source === 'himalayas' || source === 'jobicy' || source === 'arbeitnow';
  const companyPool = source === 'job_bank'
    ? COMPANIES
    : remoteSourcesPreferIntl
      ? COMPANIES.filter((c) => c.market === 'intl').concat(COMPANIES.filter((c) => c.market === 'fr').slice(0, 5))
      : COMPANIES;
  const company = rng.pick(companyPool);

  const isRemote = pickRemote(rng);
  const baseLocation = isRemote === 'remote'
    ? null
    : source === 'job_bank'
      ? rng.pick(LOCATIONS.filter((l) => l.country === 'CA'))
      : remoteSourcesPreferIntl && rng.chance(0.6)
        ? rng.pick(LOCATIONS.filter((l) => l.country !== 'FR'))
        : rng.pick(LOCATIONS);

  const contract = pickContract(rng);
  const languagePool = baseLocation?.country === 'FR' ? 'fr' : 'en';
  const language: 'fr' | 'en' = languagePool === 'fr' && rng.chance(0.9) ? 'fr' : rng.chance(0.4) ? 'fr' : 'en';

  const multiplier = baseLocation?.multiplier ?? 1;
  let salaryMin: number | null = Math.round((role.salaryEur[0] * multiplier) / 500) * 500;
  let salaryMax: number | null = Math.round((role.salaryEur[1] * multiplier) / 500) * 500;
  let salaryPeriod: 'year' | 'month' | 'hour' = 'year';
  let salaryCurrency = baseLocation?.currency ?? 'EUR';

  if (contract === 'internship') {
    salaryMin = 800 + rng.int(-200, 400);
    salaryMax = salaryMin + rng.int(200, 600);
    salaryPeriod = 'month';
  } else if (contract === 'part_time' && rng.chance(0.6)) {
    salaryMin = Math.round((role.salaryEur[0] * multiplier) / 2000);
    salaryMax = Math.round((role.salaryEur[1] * multiplier) / 2000);
    salaryPeriod = 'hour';
  }

  // ~15% of postings omit salary entirely (very common on FR boards).
  if (rng.chance(0.15)) {
    salaryMin = null;
    salaryMax = null;
    salaryCurrency = baseLocation?.currency ?? 'EUR';
  }

  // Job Bank has no employer column.
  const companyName = source === 'job_bank' && rng.chance(0.4) ? null : company.name;

  const externalId = `${source}-${idx + 1}-${rng.int(10000, 99999)}`;
  const title = language === 'fr' ? role.titleFr : role.titleEn;

  // Candidate eligibility (audience-independent facts, ARCHITECTURE.md §4b). The
  // UI doesn't surface this yet, but the canonical schema now requires it, so the
  // mock must populate it. Remote roles look like the remote boards (mostly
  // worldwide- or EMEA-open, no visa needed); on-site/hybrid roles carry the
  // neutral "unknown" default (all facts empty ⇒ verdict 'unknown', never dropped).
  const eligibility: CanonicalJob['eligibility'] =
    isRemote === 'remote'
      ? rng.chance(0.65)
        ? { worldwide: true, regions: [], countries: [], timezones: null, visa: 'not_required', raw: 'Worldwide' }
        : { worldwide: false, regions: ['EMEA'], countries: [], timezones: null, visa: 'not_required', raw: 'EMEA' }
      : { worldwide: false, regions: [], countries: [], timezones: null, visa: null, raw: null };

  const canonical: CanonicalJob = {
    title,
    company: companyName,
    location: {
      city: baseLocation?.city ?? null,
      region: baseLocation?.region ?? null,
      country: baseLocation?.country ?? (isRemote === 'remote' ? null : 'FR'),
      lat: baseLocation?.lat ?? null,
      lng: baseLocation?.lng ?? null,
    },
    contract_type: contract,
    is_remote: isRemote,
    salary_min: salaryMin,
    salary_max: salaryMax,
    salary_currency: salaryMin === null && salaryMax === null ? null : salaryCurrency,
    salary_period: salaryMin === null && salaryMax === null ? null : salaryPeriod,
    category: role.category,
    language,
    posted_date: postedDate(rng, nowMs),
    source_name: source,
    source_external_id: externalId,
    source_url: urlFor(source, externalId),
    description: buildDescription(rng, role, company, language),
    eligibility,
    raw_json: { _generated: true, role: role.category, sourceLabel: source },
    fingerprint: fingerprintFor(source, externalId),
  };

  const seenOffset = rng.int(0, 7) * 24 * 60 * 60 * 1000;
  const firstSeen = new Date(Date.parse(canonical.posted_date!) - seenOffset).toISOString();
  const lastSeen = new Date(nowMs - rng.int(0, 24) * 60 * 60 * 1000).toISOString();

  const stored: StoredJob = {
    ...canonical,
    first_seen_at: firstSeen,
    last_seen_at: lastSeen,
    status: rng.chance(0.97) ? 'active' : 'expired',
    expired_at: null,
  };
  if (stored.status === 'expired') {
    stored.expired_at = new Date(Date.parse(stored.last_seen_at) + rng.int(1, 5) * 24 * 60 * 60 * 1000).toISOString();
  }

  return stored;
}

// Stable timestamp used as "now". We anchor to a fixed point so the same seed
// reproduces the same data even if the system clock changes during dev.
const FROZEN_NOW = Date.parse('2026-06-25T09:00:00.000Z');

export function buildJobs(seed = 17): StoredJob[] {
  const rng = makeRng(seed);
  const jobs: StoredJob[] = [];
  let idx = 0;
  (Object.entries(SOURCE_DISTRIBUTION) as [SourceName, number][]).forEach(([source, count]) => {
    for (let i = 0; i < count; i++) {
      jobs.push(buildJob(rng, source, idx, FROZEN_NOW));
      idx += 1;
    }
  });
  return jobs;
}

export const JOBS: StoredJob[] = buildJobs();

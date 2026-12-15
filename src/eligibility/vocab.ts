/**
 * Candidate-eligibility controlled vocabulary + label→token dictionary.
 *
 * This is the long-tail asset of the eligibility model. Sources state *where a
 * candidate may live* in free text ("United States", "EMEA", "APAC, Australia",
 * "Worldwide"). Normalizers MUST NOT invent ad-hoc parsing — they hand the raw
 * labels to `classifyLabels()` here, which folds them onto two stable
 * vocabularies:
 *
 *   - REGION_TOKENS — supra-region tokens (the `eligibility.regions` vocab).
 *   - ISO 3166-1 alpha-2 country codes (the `eligibility.countries` vocab).
 *
 * Design rules that keep the dictionary honest:
 *   1. A country NEVER implies a region. "South Africa" → `ZA`, not `AFRICA`;
 *      "France" → `FR`, not `EUROPE`. The audience predicate matches countries
 *      and regions independently (see evaluate.ts), so keeping the two axes
 *      orthogonal is what lets us serve "the Maghreb countries" and "the AFRICA
 *      supra-region" as distinct policies. Region tokens are only emitted when a
 *      label literally names a supra-region.
 *   2. Matching is exact on a *folded* key (lowercase, diacritics + apostrophes
 *      stripped, whitespace collapsed) — never substring — so "Niger" can't
 *      accidentally match inside "Nigeria". `foldLabel` makes the keys ASCII so
 *      "Côte d'Ivoire" and "Reunion" both resolve.
 *   3. Unmapped labels are dropped silently (they become neither a region nor a
 *      country signal), so a job with only an unrecognized label stays "unknown"
 *      rather than being wrongly judged. Grep the ingest logs / re-run the
 *      measurement script to find labels worth adding here.
 *
 * The country table is the full ISO 3166-1 list (Himalayas emits the entire set
 * verbatim), generated to avoid transcription errors, plus the handful of common
 * aliases the sources actually use (USA/UK/UAE/England…).
 */
/**
 * Supra-region tokens + their zod schema live in the dependency-light canonical
 * schema (src/types.ts) so EligibilitySchema can validate `regions` against them
 * WITHOUT importing this dictionary file. Re-exported here so eligibility code
 * keeps one import surface. This module owns the label→token DICTIONARY that
 * produces the tokens; types.ts owns the token LIST. Keep both in sync with the
 * SQL mirror in supabase/migrations/0009 and the audience config in src/config.ts.
 */
export { REGION_TOKENS, RegionTokenSchema, type RegionToken } from '../types';
import type { RegionToken } from '../types';

/**
 * Fold a free-text label to a stable lookup key: strip diacritics + apostrophes,
 * lowercase, collapse whitespace. Makes "Côte d'Ivoire" → "cote divoire",
 * "Réunion" → "reunion", "  United   States " → "united states".
 */
export function foldLabel(s: string): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // combining diacritical marks
    .toLowerCase()
    .replace(/['’]/g, '') // straight + curly apostrophes
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Folded labels meaning "open to candidates anywhere" → sets `worldwide`.
 * NOTE: 'remote' is deliberately NOT here — it's a work ARRANGEMENT, not a
 * candidate ELIGIBILITY ("remote, US-only" is common). Conflating the two would
 * mark every remote-but-region-locked listing as open-to-anyone.
 */
const WORLDWIDE_LABELS = new Set(['worldwide', 'anywhere', 'global']);

/**
 * Folded supra-region label → REGION_TOKEN. Only true supra-regions live here;
 * single countries go in COUNTRY_BY_LABEL. South America/Central America fold to
 * LATAM (the closest token); Oceania folds to APAC.
 */
const REGION_BY_LABEL: Record<string, RegionToken> = {
  africa: 'AFRICA',
  mena: 'MENA',
  'middle east and north africa': 'MENA',
  emea: 'EMEA',
  europe: 'EUROPE',
  'european union': 'EU',
  eu: 'EU',
  'north america': 'NORTH_AMERICA',
  americas: 'AMERICAS',
  'the americas': 'AMERICAS',
  latam: 'LATAM',
  'latin america': 'LATAM',
  'central america': 'LATAM',
  'south america': 'LATAM',
  apac: 'APAC',
  'asia pacific': 'APAC',
  'asia-pacific': 'APAC',
  oceania: 'APAC',
  asia: 'ASIA',
  'middle east': 'MIDDLE_EAST',
  gcc: 'MIDDLE_EAST',
};

/**
 * Folded country label → ISO 3166-1 alpha-2. The bulk is the canonical ISO list
 * (the spelling Himalayas emits); the tail is real-world aliases the sources use.
 */
const COUNTRY_BY_LABEL: Record<string, string> = {
  afghanistan: 'AF',
  'aland islands': 'AX',
  albania: 'AL',
  algeria: 'DZ',
  'american samoa': 'AS',
  andorra: 'AD',
  angola: 'AO',
  anguilla: 'AI',
  antarctica: 'AQ',
  'antigua and barbuda': 'AG',
  argentina: 'AR',
  armenia: 'AM',
  aruba: 'AW',
  australia: 'AU',
  austria: 'AT',
  azerbaijan: 'AZ',
  bahamas: 'BS',
  bahrain: 'BH',
  bangladesh: 'BD',
  barbados: 'BB',
  belarus: 'BY',
  belgium: 'BE',
  belize: 'BZ',
  benin: 'BJ',
  bermuda: 'BM',
  bhutan: 'BT',
  bolivia: 'BO',
  'bonaire, sint eustatius and saba': 'BQ',
  'bosnia and herzegovina': 'BA',
  botswana: 'BW',
  'bouvet island': 'BV',
  brazil: 'BR',
  'british indian ocean territory': 'IO',
  'brunei darussalam': 'BN',
  brunei: 'BN',
  bulgaria: 'BG',
  'burkina faso': 'BF',
  burundi: 'BI',
  'cabo verde': 'CV',
  'cape verde': 'CV',
  cambodia: 'KH',
  cameroon: 'CM',
  canada: 'CA',
  'cayman islands': 'KY',
  'central african republic': 'CF',
  chad: 'TD',
  chile: 'CL',
  china: 'CN',
  'christmas island': 'CX',
  'cocos (keeling) islands': 'CC',
  colombia: 'CO',
  comoros: 'KM',
  congo: 'CG',
  'congo, the democratic republic of the': 'CD',
  'democratic republic of the congo': 'CD',
  'cook islands': 'CK',
  'costa rica': 'CR',
  'cote divoire': 'CI',
  'ivory coast': 'CI',
  croatia: 'HR',
  cuba: 'CU',
  curacao: 'CW',
  cyprus: 'CY',
  czechia: 'CZ',
  'czech republic': 'CZ',
  denmark: 'DK',
  djibouti: 'DJ',
  dominica: 'DM',
  'dominican republic': 'DO',
  ecuador: 'EC',
  egypt: 'EG',
  'el salvador': 'SV',
  'equatorial guinea': 'GQ',
  eritrea: 'ER',
  estonia: 'EE',
  eswatini: 'SZ',
  swaziland: 'SZ',
  ethiopia: 'ET',
  'falkland islands (malvinas)': 'FK',
  'faroe islands': 'FO',
  fiji: 'FJ',
  finland: 'FI',
  france: 'FR',
  'french guiana': 'GF',
  'french polynesia': 'PF',
  'french southern territories': 'TF',
  gabon: 'GA',
  gambia: 'GM',
  georgia: 'GE',
  germany: 'DE',
  ghana: 'GH',
  gibraltar: 'GI',
  greece: 'GR',
  greenland: 'GL',
  grenada: 'GD',
  guadeloupe: 'GP',
  guam: 'GU',
  guatemala: 'GT',
  guernsey: 'GG',
  guinea: 'GN',
  'guinea-bissau': 'GW',
  guyana: 'GY',
  haiti: 'HT',
  'heard island and mcdonald islands': 'HM',
  'holy see (vatican city state)': 'VA',
  'vatican city': 'VA',
  vatican: 'VA',
  honduras: 'HN',
  'hong kong': 'HK',
  hungary: 'HU',
  iceland: 'IS',
  india: 'IN',
  indonesia: 'ID',
  iran: 'IR',
  iraq: 'IQ',
  ireland: 'IE',
  'isle of man': 'IM',
  israel: 'IL',
  italy: 'IT',
  jamaica: 'JM',
  japan: 'JP',
  jersey: 'JE',
  jordan: 'JO',
  kazakhstan: 'KZ',
  kenya: 'KE',
  kiribati: 'KI',
  kuwait: 'KW',
  kyrgyzstan: 'KG',
  'lao peoples democratic republic': 'LA',
  laos: 'LA',
  latvia: 'LV',
  lebanon: 'LB',
  lesotho: 'LS',
  liberia: 'LR',
  libya: 'LY',
  liechtenstein: 'LI',
  lithuania: 'LT',
  luxembourg: 'LU',
  macao: 'MO',
  macau: 'MO',
  madagascar: 'MG',
  malawi: 'MW',
  malaysia: 'MY',
  maldives: 'MV',
  mali: 'ML',
  malta: 'MT',
  'marshall islands': 'MH',
  martinique: 'MQ',
  mauritania: 'MR',
  mauritius: 'MU',
  mayotte: 'YT',
  mexico: 'MX',
  'micronesia, federated states of': 'FM',
  micronesia: 'FM',
  moldova: 'MD',
  monaco: 'MC',
  mongolia: 'MN',
  montenegro: 'ME',
  montserrat: 'MS',
  morocco: 'MA',
  mozambique: 'MZ',
  myanmar: 'MM',
  burma: 'MM',
  namibia: 'NA',
  nauru: 'NR',
  nepal: 'NP',
  netherlands: 'NL',
  'new caledonia': 'NC',
  'new zealand': 'NZ',
  nicaragua: 'NI',
  niger: 'NE',
  nigeria: 'NG',
  niue: 'NU',
  'norfolk island': 'NF',
  'north korea': 'KP',
  'north macedonia': 'MK',
  macedonia: 'MK',
  'northern mariana islands': 'MP',
  norway: 'NO',
  oman: 'OM',
  pakistan: 'PK',
  palau: 'PW',
  'palestine, state of': 'PS',
  palestine: 'PS',
  panama: 'PA',
  'papua new guinea': 'PG',
  paraguay: 'PY',
  peru: 'PE',
  philippines: 'PH',
  pitcairn: 'PN',
  poland: 'PL',
  portugal: 'PT',
  'puerto rico': 'PR',
  qatar: 'QA',
  reunion: 'RE',
  romania: 'RO',
  'russian federation': 'RU',
  russia: 'RU',
  rwanda: 'RW',
  'saint barthelemy': 'BL',
  'saint helena, ascension and tristan da cunha': 'SH',
  'saint kitts and nevis': 'KN',
  'saint lucia': 'LC',
  'saint martin (french part)': 'MF',
  'saint pierre and miquelon': 'PM',
  'saint vincent and the grenadines': 'VC',
  samoa: 'WS',
  'san marino': 'SM',
  'sao tome and principe': 'ST',
  'saudi arabia': 'SA',
  senegal: 'SN',
  serbia: 'RS',
  seychelles: 'SC',
  'sierra leone': 'SL',
  singapore: 'SG',
  'sint maarten (dutch part)': 'SX',
  slovakia: 'SK',
  slovenia: 'SI',
  'solomon islands': 'SB',
  somalia: 'SO',
  'south africa': 'ZA',
  'south georgia and the south sandwich islands': 'GS',
  'south korea': 'KR',
  'south sudan': 'SS',
  spain: 'ES',
  'sri lanka': 'LK',
  sudan: 'SD',
  suriname: 'SR',
  'svalbard and jan mayen': 'SJ',
  sweden: 'SE',
  switzerland: 'CH',
  'syrian arab republic': 'SY',
  syria: 'SY',
  taiwan: 'TW',
  tajikistan: 'TJ',
  tanzania: 'TZ',
  thailand: 'TH',
  'timor-leste': 'TL',
  togo: 'TG',
  tokelau: 'TK',
  tonga: 'TO',
  'trinidad and tobago': 'TT',
  tunisia: 'TN',
  turkey: 'TR',
  turkmenistan: 'TM',
  'turks and caicos islands': 'TC',
  tuvalu: 'TV',
  uganda: 'UG',
  ukraine: 'UA',
  'united arab emirates': 'AE',
  uae: 'AE',
  'united kingdom': 'GB',
  uk: 'GB',
  'great britain': 'GB',
  britain: 'GB',
  england: 'GB',
  scotland: 'GB',
  wales: 'GB',
  'northern ireland': 'GB',
  'united states': 'US',
  'united states of america': 'US',
  usa: 'US',
  'united states minor outlying islands': 'UM',
  uruguay: 'UY',
  uzbekistan: 'UZ',
  vanuatu: 'VU',
  venezuela: 'VE',
  vietnam: 'VN',
  'virgin islands, british': 'VG',
  'virgin islands, u.s.': 'VI',
  'wallis and futuna': 'WF',
  'western sahara': 'EH',
  yemen: 'YE',
  zambia: 'ZM',
  zimbabwe: 'ZW',
};

/**
 * Look up ONE already-folded key against the country table only (no regions, no
 * worldwide). Exported so the PHYSICAL-location resolver (src/location/) can
 * reuse this dictionary instead of duplicating the ISO list — the two modules
 * answer different questions (who may take the job vs where the job is) but
 * share the same country spellings and aliases.
 *
 * Takes a FOLDED key (caller applies foldLabel) so a resolver doing token-window
 * matching folds once and looks up many times.
 */
export function lookupFoldedCountry(foldedKey: string): string | null {
  if (!foldedKey) return null;
  return COUNTRY_BY_LABEL[foldedKey] ?? null;
}

/** Outcome of mapping a stream of raw restriction labels. */
export interface ClassifiedLabels {
  /** An explicit worldwide/anywhere token was present. */
  worldwide: boolean;
  /** Distinct supra-region tokens, in first-seen order. */
  regions: RegionToken[];
  /** Distinct ISO 3166-1 alpha-2 country codes, in first-seen order. */
  countries: string[];
}

type Match = { worldwide: true } | { region: RegionToken } | { country: string } | null;

function matchKey(key: string): Match {
  if (!key) return null;
  if (WORLDWIDE_LABELS.has(key)) return { worldwide: true };
  const region = REGION_BY_LABEL[key];
  if (region) return { region };
  const country = COUNTRY_BY_LABEL[key];
  if (country) return { country };
  return null;
}

/**
 * Classify a list of raw restriction labels into worldwide/regions/countries.
 *
 * Each label is first matched AS A WHOLE (so comma-bearing ISO names like
 * "Congo, The Democratic Republic of the" or "Virgin Islands, British" resolve
 * correctly). Only if the whole label doesn't match is it split on any common
 * list separator — comma, slash, semicolon, pipe, or ampersand — and each part
 * matched. That covers comma-joined *lists* ("USA, Canada") and city/region/
 * country strings ("London, England, United Kingdom") AS WELL AS the slash/
 * semicolon forms boards actually emit ("EMEA / Americas", "APAC; Australia",
 * "US | Canada", "UK & Ireland"), which split-on-comma alone tokenized to
 * nothing — leaving the job wrongly `unknown`. Empty fragments are ignored, so a
 * trailing separator ("Denver, ") never reads as worldwide.
 */
export function classifyLabels(labels: readonly string[]): ClassifiedLabels {
  let worldwide = false;
  const regions = new Set<RegionToken>();
  const countries = new Set<string>();

  const apply = (m: Match): boolean => {
    if (!m) return false;
    if ('worldwide' in m) worldwide = true;
    else if ('region' in m) regions.add(m.region);
    else countries.add(m.country);
    return true;
  };

  for (const label of labels) {
    if (!label) continue;
    if (apply(matchKey(foldLabel(label)))) continue;
    for (const part of label.split(/[,/;|&]/)) apply(matchKey(foldLabel(part)));
  }

  return { worldwide, regions: [...regions], countries: [...countries] };
}

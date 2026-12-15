/**
 * PHYSICAL-location gazetteer — city / subdivision label → ISO 3166-1 alpha-2.
 *
 * This is the second curated dictionary in the project, and it is deliberately
 * NOT the same asset as src/eligibility/vocab.ts. The two answer different
 * questions:
 *
 *   vocab.ts    "who may take this job"  (candidate eligibility, §4b)
 *   gazetteer   "where does this job sit" (physical location)
 *
 * They share the COUNTRY table (vocab's `lookupFoldedCountry`, the full ISO list
 * + aliases) because country SPELLINGS are the same question either way. What
 * lives here is the part vocab has no reason to know: cities and subdivisions.
 *
 * WHY THIS EXISTS
 *   ATS and Arbeitnow state a job's location as free text and nothing else —
 *   "Paris, France", "Toronto", "Hybrid", "San Francisco Bay Area". Until now
 *   every normalizer wrote `country: null` because it "isn't reliably derivable
 *   from a city name". The visa-sponsored country gate (evaluate.ts) needs that
 *   country, so this makes it derivable for a CURATED set of places and honestly
 *   `null` everywhere else.
 *
 * DESIGN RULES (same stance as vocab.ts — see its header)
 *   1. Keys are FOLDED (foldLabel: lowercased, diacritics + apostrophes stripped,
 *      whitespace collapsed) so "Montréal" and "Montreal" share one entry.
 *   2. Matching is EXACT on a key, never substring. The resolver may try
 *      whole-word token windows, but each window is still looked up exactly.
 *   3. Unmapped ⇒ null, never guessed. An unresolved location yields the
 *      'unknown' verdict, which is kept and shown — never dropped.
 *   4. **Ambiguous bare names are OMITTED, not guessed** — in BOTH directions.
 *      A wrong resolution to an out-of-scope country makes the job 'ineligible',
 *      which the ingest gate DELETES; a wrong resolution to a DESTINATION country
 *      makes it 'eligible', which offers a candidate a relocation that does not
 *      exist. Both are confident lies, so we bias to `null` — an omission makes
 *      the job 'unknown', which is kept and never claimed.
 *      Casualties of that rule, listed so nobody "helpfully" adds them back:
 *        cambridge (UK / Massachusetts)   birmingham (UK / Alabama)
 *        victoria  (BC Canada / AU state) newcastle  (UK / NSW Australia)
 *        london    -> GB by weight; "London, Ontario" is caught by the
 *                     subdivision pass and "London, ON" by the CODE pass (rule 6)
 *        santiago  -> omitted (Chile / de Compostela ES); the two spelled-out
 *                     forms are keys instead, so neither reading is guessed
 *        guadalajara (Mexico / Spain)     leon / toledo / cartagena / merida
 *        cordoba   (Spain / Argentina)    waterloo (Belgium / Ontario)
 *        richmond  (BC Canada / Virginia) windsor / kingston
 *   5. Where BOTH readings are out of scope, a dominant-usage pick is fine and
 *      harmless (the verdict is 'ineligible' either way): `san jose` → US (San
 *      Jose CA dominates a tech-jobs corpus over San José, Costa Rica).
 *   6. City names alone are NOT enough for the `"City, ST"` shape that dominates
 *      North-American ATS labels, because dozens of US cities are named after
 *      European ones ("Melbourne, FL", "Paris, TX", "Naples, FL"). The trailing
 *      code is the disambiguating token, so it gets its own table
 *      (SUBDIVISION_CODE_CLAIMANTS) that records EVERY country plausibly claiming
 *      those letters. Rule 4 then applies to codes: a code resolves on its own
 *      only when it has exactly one claimant, and otherwise merely corroborates
 *      or vetoes the city reading. See resolve.ts.
 */

/**
 * Country-level subdivisions (states, provinces, régions, comunidades).
 * Consulted in the AUTHORITATIVE pass alongside country names, because a
 * subdivision pins the country as firmly as the country name does — and it
 * disambiguates a city that would otherwise be a coin-flip ("London, Ontario").
 */
export const SUBDIVISION_BY_LABEL: Record<string, string> = {
  // --- Canada -------------------------------------------------------------
  alberta: 'CA',
  'british columbia': 'CA',
  manitoba: 'CA',
  'new brunswick': 'CA',
  'newfoundland and labrador': 'CA',
  'northwest territories': 'CA',
  'nova scotia': 'CA',
  nunavut: 'CA',
  ontario: 'CA',
  'prince edward island': 'CA',
  quebec: 'CA',
  saskatchewan: 'CA',
  yukon: 'CA',
  // --- France (régions) ---------------------------------------------------
  'ile de france': 'FR',
  'auvergne rhone alpes': 'FR',
  'nouvelle aquitaine': 'FR',
  occitanie: 'FR',
  'hauts de france': 'FR',
  'grand est': 'FR',
  'provence alpes cote dazur': 'FR',
  'pays de la loire': 'FR',
  bretagne: 'FR',
  brittany: 'FR',
  normandie: 'FR',
  normandy: 'FR',
  'bourgogne franche comte': 'FR',
  'centre val de loire': 'FR',
  corse: 'FR',
  // --- Italy (regioni) ----------------------------------------------------
  lombardia: 'IT',
  lombardy: 'IT',
  lazio: 'IT',
  campania: 'IT',
  sicilia: 'IT',
  sicily: 'IT',
  veneto: 'IT',
  piemonte: 'IT',
  piedmont: 'IT',
  'emilia romagna': 'IT',
  puglia: 'IT',
  apulia: 'IT',
  toscana: 'IT',
  tuscany: 'IT',
  calabria: 'IT',
  sardegna: 'IT',
  sardinia: 'IT',
  liguria: 'IT',
  abruzzo: 'IT',
  'friuli venezia giulia': 'IT',
  'trentino alto adige': 'IT',
  umbria: 'IT',
  basilicata: 'IT',
  molise: 'IT',
  // --- Belgium ------------------------------------------------------------
  flanders: 'BE',
  vlaanderen: 'BE',
  wallonia: 'BE',
  wallonie: 'BE',
  'brussels capital region': 'BE',
  'region de bruxelles capitale': 'BE',
  'vlaams brabant': 'BE',
  'oost vlaanderen': 'BE',
  'west vlaanderen': 'BE',
  // --- Australia ----------------------------------------------------------
  'new south wales': 'AU',
  queensland: 'AU',
  'western australia': 'AU',
  'south australia': 'AU',
  tasmania: 'AU',
  'australian capital territory': 'AU',
  'northern territory': 'AU',
  // NOTE: bare 'victoria' omitted — AU state vs Victoria BC (both plausible,
  // and BOTH are sponsor-target countries, so a wrong pick is not even safe.)
  // --- Spain (comunidades autónomas) --------------------------------------
  catalunya: 'ES',
  catalonia: 'ES',
  cataluna: 'ES',
  andalucia: 'ES',
  andalusia: 'ES',
  galicia: 'ES',
  'pais vasco': 'ES',
  'basque country': 'ES',
  'castilla y leon': 'ES',
  'castilla la mancha': 'ES',
  aragon: 'ES',
  asturias: 'ES',
  extremadura: 'ES',
  navarra: 'ES',
  cantabria: 'ES',
  'la rioja': 'ES',
  'islas baleares': 'ES',
  'balearic islands': 'ES',
  canarias: 'ES',
  'canary islands': 'ES',
  // --- United States (50 + DC) — needed to resolve OUT of scope confidently -
  alabama: 'US',
  alaska: 'US',
  arizona: 'US',
  arkansas: 'US',
  california: 'US',
  colorado: 'US',
  connecticut: 'US',
  delaware: 'US',
  florida: 'US',
  hawaii: 'US',
  idaho: 'US',
  illinois: 'US',
  indiana: 'US',
  iowa: 'US',
  kansas: 'US',
  kentucky: 'US',
  louisiana: 'US',
  maine: 'US',
  maryland: 'US',
  massachusetts: 'US',
  michigan: 'US',
  minnesota: 'US',
  mississippi: 'US',
  missouri: 'US',
  montana: 'US',
  nebraska: 'US',
  nevada: 'US',
  'new hampshire': 'US',
  'new jersey': 'US',
  'new mexico': 'US',
  'new york state': 'US',
  'north carolina': 'US',
  'north dakota': 'US',
  ohio: 'US',
  oklahoma: 'US',
  oregon: 'US',
  pennsylvania: 'US',
  'rhode island': 'US',
  'south carolina': 'US',
  'south dakota': 'US',
  tennessee: 'US',
  texas: 'US',
  utah: 'US',
  vermont: 'US',
  virginia: 'US',
  washington: 'US',
  'west virginia': 'US',
  wisconsin: 'US',
  wyoming: 'US',
  'district of columbia': 'US',
  // NOTE: 'georgia' omitted — US state vs the country Georgia (GE), which vocab
  // already maps. See AMBIGUOUS_COUNTRY_KEYS in resolve.ts.
  // --- Germany / other hubs (enough to resolve confidently out of scope) ---
  bavaria: 'DE',
  bayern: 'DE',
  'nordrhein westfalen': 'DE',
  'north rhine westphalia': 'DE',
  hessen: 'DE',
  'baden wurttemberg': 'DE',
  sachsen: 'DE',
  niedersachsen: 'DE',
  // NOTE: abbreviations (NSW, ON, CA, …) deliberately do NOT live here. They are
  // ambiguous across subdivision systems and unsafe as free-floating words, so
  // they get their own table with claimant lists — see below.
};

/**
 * Subdivision CODE → EVERY country that plausibly claims those two/three letters.
 *
 * WHY A SEPARATE TABLE (design rule 6)
 *   `"City, ST"` is the dominant North-American ATS shape, and the city half of it
 *   is a trap: dozens of US cities carry European names. Resolving on the city
 *   alone maps "Melbourne, FL" → AU, "Paris, TX" → FR, "Naples, FL" → IT — a job
 *   in Florida sold to a Maghreb candidate as a sponsored relocation to Australia.
 *   The trailing code is the token that settles it, so it must be read, not
 *   dropped.
 *
 * WHY CLAIMANT LISTS AND NOT ONE COUNTRY
 *   The letters are genuinely shared:
 *     CA  California / Canada                 WA  Washington / Western Australia
 *     DE  Delaware   / Germany                TN  Tennessee  / Tunisia
 *     ON  Ontario only                        ← safe to resolve alone
 *   A code with ONE claimant is authoritative (it pins the country as firmly as a
 *   spelled-out province). A code with several only CORROBORATES or VETOES the
 *   city reading — never picks a winner. resolve.ts implements exactly that.
 *
 * SCOPE — the two systems whose codes actually appear bare in board labels
 * (US states + DC, Canadian provinces) plus Australian states, each merged with
 * the ISO-2 COUNTRY of the same letters where one exists, which is what makes
 * "Berlin, DE", "Casablanca, MA", "Tunis, TN" and "Vancouver, CA" corroborate
 * instead of veto.
 *
 * A claimant list is evidence FOR a reading, so it holds only readings we would
 * be willing to return. Collisions with a DESTINATION market's own province
 * codes are the opposite — a reason to doubt — and live in their own set below;
 * folding them in here would have "Venice, CA" corroborate IT via Cagliari and
 * re-create the exact false-eligible this table exists to kill.
 *
 * Keys are folded (lowercase). Matched ONLY as a whole label or a whole
 * comma-part, never inside a word window — "or", "in", "me" and "act" are
 * ordinary English words and would fire constantly as free-floating tokens.
 */
export const SUBDIVISION_CODE_CLAIMANTS: Record<string, readonly string[]> = {
  // --- United States (50 + DC) ---------------------------------------------
  al: ['US', 'AL'], //  Alabama        / Albania
  ak: ['US'],
  az: ['US'],
  ar: ['US', 'AR'], //  Arkansas       / Argentina
  ca: ['US', 'CA'], //  California     / Canada
  co: ['US', 'CO'], //  Colorado       / Colombia
  ct: ['US'],
  de: ['US', 'DE'], //  Delaware       / Germany
  fl: ['US'],
  ga: ['US', 'GA'], //  Georgia        / Gabon
  hi: ['US'],
  id: ['US', 'ID'], //  Idaho          / Indonesia
  il: ['US', 'IL'], //  Illinois       / Israel
  in: ['US', 'IN'], //  Indiana        / India
  ia: ['US'],
  ks: ['US'],
  ky: ['US', 'KY'], //  Kentucky       / Cayman Islands
  la: ['US', 'LA'], //  Louisiana      / Laos
  me: ['US', 'ME'], //  Maine          / Montenegro
  md: ['US', 'MD'], //  Maryland       / Moldova
  ma: ['US', 'MA'], //  Massachusetts  / Morocco
  mi: ['US'],
  mn: ['US', 'MN'], //  Minnesota      / Mongolia
  ms: ['US', 'MS'], //  Mississippi    / Montserrat
  mo: ['US', 'MO'], //  Missouri       / Macao
  mt: ['US', 'MT'], //  Montana        / Malta
  ne: ['US', 'NE'], //  Nebraska       / Niger
  nv: ['US'],
  nh: ['US'],
  nj: ['US'],
  nm: ['US'],
  ny: ['US'],
  nc: ['US', 'NC'], //  North Carolina / New Caledonia
  nd: ['US'],
  oh: ['US'],
  ok: ['US'],
  or: ['US'],
  pa: ['US', 'PA'], //  Pennsylvania   / Panama
  ri: ['US'],
  sc: ['US', 'SC'], //  South Carolina / Seychelles
  sd: ['US', 'SD'], //  South Dakota   / Sudan
  tn: ['US', 'TN'], //  Tennessee      / Tunisia
  tx: ['US'],
  ut: ['US'],
  vt: ['US'],
  va: ['US', 'VA'], //  Virginia       / Holy See
  wa: ['US', 'AU'], //  Washington     / Western Australia
  wv: ['US'],
  wi: ['US'],
  wy: ['US'],
  dc: ['US'],
  // --- Canada (provinces + territories) ------------------------------------
  ab: ['CA'],
  bc: ['CA'],
  mb: ['CA'],
  nb: ['CA'],
  nl: ['CA', 'NL'], //  Newfoundland and Labrador / Netherlands
  ns: ['CA'],
  nt: ['CA', 'AU'], //  Northwest Territories     / Northern Territory
  nu: ['CA', 'NU'], //  Nunavut                   / Niue
  on: ['CA'],
  pe: ['CA', 'PE'], //  Prince Edward Island      / Peru
  qc: ['CA'],
  sk: ['CA'],
  yt: ['CA', 'YT'], //  Yukon                     / Mayotte
  // --- Australia (states + territories) ------------------------------------
  nsw: ['AU'],
  vic: ['AU'],
  qld: ['AU'],
  tas: ['AU'],
  act: ['AU'],
  sa: ['AU', 'SA'], // South Australia / Saudi Arabia
};

/**
 * Codes above that ALSO name a province of a destination market (Italy, Spain).
 * They are barred from resolving on their own — never from corroborating, which
 * they cannot do anyway since the destination is not among their claimants.
 *
 * The point is symmetry with rule 4. Without this set, "Catania, CT" and
 * "Milano, MI" would resolve to the single US claimant and DELETE a real Italian
 * job, which is the same class of confident lie as "Melbourne, FL" → AU. With
 * it, both fall to the city pass, get vetoed by a claimant list that cannot mean
 * IT, and come out `null` — honestly unknown rather than wrongly American.
 *
 * Resolving them CORRECTLY would need a city+code pair table (Catania+CT → IT),
 * which is a real asset to build the day Italian province labels show up in the
 * corpus. They have not: Italian and Spanish boards spell the country or region
 * out ("Milano, Italia", "Sevilla, Andalucía"), which pass 1 already catches.
 *
 * Canada and Australia are absent by construction — their province/state codes
 * are first-class claimants above, so "Toronto, ON" resolves rather than doubts.
 */
export const DESTINATION_COLLIDING_CODES: ReadonlySet<string> = new Set([
  // --- Italian provinces ---------------------------------------------------
  'al', // Alessandria
  'ar', // Arezzo
  'ca', // Cagliari
  'co', // Como
  'ct', // Catania
  'mb', // Monza e Brianza
  'me', // Messina
  'mi', // Milano
  'mn', // Mantova
  'mo', // Modena
  'ms', // Massa-Carrara
  'mt', // Matera
  'nu', // Nuoro
  'or', // Oristano  (also Ourense, ES)
  'pa', // Palermo
  'pe', // Pescara
  'ri', // Rieti
  'sa', // Salerno   (also Salamanca, ES)
  'tn', // Trento
  'va', // Varese    (also Valladolid, ES)
  'vt', // Viterbo
  // --- Spanish provinces not already listed --------------------------------
  'ab', // Albacete
  'ma', // Málaga
]);

/**
 * City → ISO-2. Comprehensive for the six sponsor-target countries (that is the
 * IN-scope determination and must not miss), and top hubs elsewhere (enough to
 * say "confidently out of scope"; a miss there costs only an 'unknown').
 */
export const CITY_BY_LABEL: Record<string, string> = {
  // ======================= SPONSOR-TARGET COUNTRIES ========================
  // --- Canada -------------------------------------------------------------
  toronto: 'CA',
  montreal: 'CA',
  vancouver: 'CA',
  ottawa: 'CA',
  calgary: 'CA',
  edmonton: 'CA',
  'quebec city': 'CA',
  winnipeg: 'CA',
  hamilton: 'CA',
  kitchener: 'CA',
  halifax: 'CA',
  saskatoon: 'CA',
  regina: 'CA',
  mississauga: 'CA',
  brampton: 'CA',
  markham: 'CA',
  burnaby: 'CA',
  gatineau: 'CA',
  laval: 'CA',
  sherbrooke: 'CA',
  kelowna: 'CA',
  guelph: 'CA',
  oshawa: 'CA',
  barrie: 'CA',
  'st johns': 'CA',
  moncton: 'CA',
  fredericton: 'CA',
  charlottetown: 'CA',
  whitehorse: 'CA',
  yellowknife: 'CA',
  'north york': 'CA',
  scarborough: 'CA',
  etobicoke: 'CA',
  // --- France -------------------------------------------------------------
  paris: 'FR',
  lyon: 'FR',
  marseille: 'FR',
  toulouse: 'FR',
  nice: 'FR',
  nantes: 'FR',
  montpellier: 'FR',
  strasbourg: 'FR',
  bordeaux: 'FR',
  lille: 'FR',
  rennes: 'FR',
  reims: 'FR',
  'saint etienne': 'FR',
  toulon: 'FR',
  grenoble: 'FR',
  dijon: 'FR',
  angers: 'FR',
  nimes: 'FR',
  villeurbanne: 'FR',
  'clermont ferrand': 'FR',
  'le mans': 'FR',
  'aix en provence': 'FR',
  brest: 'FR',
  tours: 'FR',
  amiens: 'FR',
  limoges: 'FR',
  annecy: 'FR',
  perpignan: 'FR',
  'boulogne billancourt': 'FR',
  metz: 'FR',
  besancon: 'FR',
  orleans: 'FR',
  rouen: 'FR',
  mulhouse: 'FR',
  caen: 'FR',
  nancy: 'FR',
  argenteuil: 'FR',
  montreuil: 'FR',
  roubaix: 'FR',
  avignon: 'FR',
  versailles: 'FR',
  'la rochelle': 'FR',
  biarritz: 'FR',
  'sophia antipolis': 'FR',
  'issy les moulineaux': 'FR',
  'levallois perret': 'FR',
  'neuilly sur seine': 'FR',
  'la defense': 'FR',
  courbevoie: 'FR',
  nanterre: 'FR',
  'saint ouen': 'FR',
  'ivry sur seine': 'FR',
  cergy: 'FR',
  massy: 'FR',
  orsay: 'FR',
  palaiseau: 'FR',
  // --- Italy --------------------------------------------------------------
  rome: 'IT',
  roma: 'IT',
  milan: 'IT',
  milano: 'IT',
  naples: 'IT',
  napoli: 'IT',
  turin: 'IT',
  torino: 'IT',
  palermo: 'IT',
  genoa: 'IT',
  genova: 'IT',
  bologna: 'IT',
  florence: 'IT',
  firenze: 'IT',
  bari: 'IT',
  catania: 'IT',
  venice: 'IT',
  venezia: 'IT',
  verona: 'IT',
  messina: 'IT',
  padua: 'IT',
  padova: 'IT',
  trieste: 'IT',
  brescia: 'IT',
  parma: 'IT',
  modena: 'IT',
  'reggio emilia': 'IT',
  perugia: 'IT',
  ravenna: 'IT',
  livorno: 'IT',
  cagliari: 'IT',
  rimini: 'IT',
  salerno: 'IT',
  ferrara: 'IT',
  monza: 'IT',
  bergamo: 'IT',
  trento: 'IT',
  vicenza: 'IT',
  bolzano: 'IT',
  novara: 'IT',
  ancona: 'IT',
  udine: 'IT',
  pisa: 'IT',
  lecce: 'IT',
  treviso: 'IT',
  como: 'IT',
  varese: 'IT',
  pavia: 'IT',
  // --- Belgium ------------------------------------------------------------
  brussels: 'BE',
  bruxelles: 'BE',
  brussel: 'BE',
  antwerp: 'BE',
  antwerpen: 'BE',
  anvers: 'BE',
  ghent: 'BE',
  gent: 'BE',
  gand: 'BE',
  charleroi: 'BE',
  liege: 'BE',
  luik: 'BE',
  bruges: 'BE',
  brugge: 'BE',
  namur: 'BE',
  leuven: 'BE',
  louvain: 'BE',
  mons: 'BE',
  mechelen: 'BE',
  aalst: 'BE',
  hasselt: 'BE',
  kortrijk: 'BE',
  ostend: 'BE',
  oostende: 'BE',
  genk: 'BE',
  roeselare: 'BE',
  tournai: 'BE',
  verviers: 'BE',
  mouscron: 'BE',
  'sint niklaas': 'BE',
  wavre: 'BE',
  zaventem: 'BE',
  diegem: 'BE',
  // --- Australia ----------------------------------------------------------
  sydney: 'AU',
  melbourne: 'AU',
  brisbane: 'AU',
  perth: 'AU',
  adelaide: 'AU',
  'gold coast': 'AU',
  canberra: 'AU',
  wollongong: 'AU',
  hobart: 'AU',
  geelong: 'AU',
  townsville: 'AU',
  cairns: 'AU',
  darwin: 'AU',
  toowoomba: 'AU',
  ballarat: 'AU',
  bendigo: 'AU',
  launceston: 'AU',
  mackay: 'AU',
  rockhampton: 'AU',
  bunbury: 'AU',
  'sunshine coast': 'AU',
  'coffs harbour': 'AU',
  'wagga wagga': 'AU',
  'hervey bay': 'AU',
  albury: 'AU',
  'port macquarie': 'AU',
  parramatta: 'AU',
  // --- Spain --------------------------------------------------------------
  madrid: 'ES',
  barcelona: 'ES',
  valencia: 'ES',
  seville: 'ES',
  sevilla: 'ES',
  zaragoza: 'ES',
  malaga: 'ES',
  murcia: 'ES',
  palma: 'ES',
  'palma de mallorca': 'ES',
  'las palmas': 'ES',
  bilbao: 'ES',
  alicante: 'ES',
  valladolid: 'ES',
  vigo: 'ES',
  gijon: 'ES',
  hospitalet: 'ES',
  'la coruna': 'ES',
  'a coruna': 'ES',
  granada: 'ES',
  vitoria: 'ES',
  elche: 'ES',
  oviedo: 'ES',
  badalona: 'ES',
  terrassa: 'ES',
  jerez: 'ES',
  sabadell: 'ES',
  mostoles: 'ES',
  'santa cruz de tenerife': 'ES',
  pamplona: 'ES',
  almeria: 'ES',
  'alcala de henares': 'ES',
  fuenlabrada: 'ES',
  leganes: 'ES',
  'san sebastian': 'ES',
  donostia: 'ES',
  santander: 'ES',
  castellon: 'ES',
  burgos: 'ES',
  albacete: 'ES',
  getafe: 'ES',
  salamanca: 'ES',
  // Bare `santiago` is omitted under rule 4 (Chile vs Santiago de Compostela,
  // and ES is a destination market). Both spelled-out forms are keys instead —
  // "Santiago de Compostela" is three folded words, inside MAX_WINDOW, so it is
  // matched before the window descent can reach `santiago` on its own.
  'santiago de compostela': 'ES',
  logrono: 'ES',
  huelva: 'ES',
  marbella: 'ES',
  lleida: 'ES',
  tarragona: 'ES',
  cadiz: 'ES',
  girona: 'ES',

  // ============================ GLOBAL HUBS ================================
  // Out-of-scope determination only. A miss here costs an 'unknown', not a
  // wrong verdict, so coverage is "top hubs", not exhaustive.
  // --- United States ------------------------------------------------------
  'san francisco': 'US',
  'san francisco bay area': 'US',
  'bay area': 'US',
  'new york': 'US',
  'new york city': 'US',
  nyc: 'US',
  brooklyn: 'US',
  manhattan: 'US',
  'los angeles': 'US',
  chicago: 'US',
  seattle: 'US',
  boston: 'US',
  austin: 'US',
  denver: 'US',
  atlanta: 'US',
  dallas: 'US',
  houston: 'US',
  philadelphia: 'US',
  phoenix: 'US',
  'san diego': 'US',
  'san jose': 'US', // San Jose CA dominates a tech corpus; CR reading also out of scope.
  portland: 'US',
  miami: 'US',
  'washington dc': 'US',
  'washington d c': 'US',
  minneapolis: 'US',
  detroit: 'US',
  'salt lake city': 'US',
  raleigh: 'US',
  durham: 'US',
  charlotte: 'US',
  nashville: 'US',
  pittsburgh: 'US',
  'san antonio': 'US',
  columbus: 'US',
  indianapolis: 'US',
  'kansas city': 'US',
  'st louis': 'US',
  'las vegas': 'US',
  sacramento: 'US',
  orlando: 'US',
  tampa: 'US',
  'palo alto': 'US',
  'mountain view': 'US',
  'menlo park': 'US',
  sunnyvale: 'US',
  'santa clara': 'US',
  cupertino: 'US',
  'redwood city': 'US',
  oakland: 'US',
  berkeley: 'US',
  boulder: 'US',
  'ann arbor': 'US',
  // --- United Kingdom & Ireland -------------------------------------------
  london: 'GB',
  manchester: 'GB',
  edinburgh: 'GB',
  glasgow: 'GB',
  bristol: 'GB',
  leeds: 'GB',
  liverpool: 'GB',
  sheffield: 'GB',
  cardiff: 'GB',
  belfast: 'GB',
  nottingham: 'GB',
  'newcastle upon tyne': 'GB',
  oxford: 'GB',
  brighton: 'GB',
  reading: 'GB',
  southampton: 'GB',
  'milton keynes': 'GB',
  aberdeen: 'GB',
  dundee: 'GB',
  york: 'GB',
  coventry: 'GB',
  leicester: 'GB',
  norwich: 'GB',
  exeter: 'GB',
  // Added from a live coverage run over the 3,128 sponsored rows — each of these
  // was an unresolved label appearing >= 2 times. All out-of-scope, so they only
  // move rows from 'unknown' into a correct 'ineligible'.
  'covent garden': 'GB',
  winnersh: 'GB',
  derby: 'GB',
  daresbury: 'GB',
  solihull: 'GB',
  maidstone: 'GB',
  slough: 'GB',
  swindon: 'GB',
  ipswich: 'GB',
  guildford: 'GB',
  basingstoke: 'GB',
  farnborough: 'GB',
  dublin: 'IE',
  cork: 'IE',
  galway: 'IE',
  limerick: 'IE',
  // --- Germany, Austria, Switzerland --------------------------------------
  berlin: 'DE',
  munich: 'DE',
  munchen: 'DE',
  hamburg: 'DE',
  frankfurt: 'DE',
  'frankfurt am main': 'DE',
  cologne: 'DE',
  koln: 'DE',
  stuttgart: 'DE',
  dusseldorf: 'DE',
  dortmund: 'DE',
  essen: 'DE',
  leipzig: 'DE',
  bremen: 'DE',
  dresden: 'DE',
  hannover: 'DE',
  nuremberg: 'DE',
  nurnberg: 'DE',
  karlsruhe: 'DE',
  mannheim: 'DE',
  bonn: 'DE',
  heidelberg: 'DE',
  potsdam: 'DE',
  jena: 'DE',
  ulm: 'DE',
  aachen: 'DE',
  freiburg: 'DE',
  augsburg: 'DE',
  wolfsburg: 'DE',
  vienna: 'AT',
  wien: 'AT',
  graz: 'AT',
  salzburg: 'AT',
  linz: 'AT',
  innsbruck: 'AT',
  zurich: 'CH',
  geneva: 'CH',
  basel: 'CH',
  bern: 'CH',
  lausanne: 'CH',
  zug: 'CH',
  // --- Benelux (non-BE) & Nordics -----------------------------------------
  amsterdam: 'NL',
  rotterdam: 'NL',
  'the hague': 'NL',
  'den haag': 'NL',
  utrecht: 'NL',
  eindhoven: 'NL',
  delft: 'NL',
  groningen: 'NL',
  stockholm: 'SE',
  gothenburg: 'SE',
  malmo: 'SE',
  copenhagen: 'DK',
  oslo: 'NO',
  helsinki: 'FI',
  reykjavik: 'IS',
  // --- Rest of Europe -----------------------------------------------------
  warsaw: 'PL',
  warszawa: 'PL',
  krakow: 'PL',
  wroclaw: 'PL',
  gdansk: 'PL',
  poznan: 'PL',
  lodz: 'PL',
  katowice: 'PL',
  lisbon: 'PT',
  lisboa: 'PT',
  porto: 'PT',
  braga: 'PT',
  coimbra: 'PT',
  prague: 'CZ',
  praha: 'CZ',
  brno: 'CZ',
  bucharest: 'RO',
  cluj: 'RO',
  'cluj napoca': 'RO',
  timisoara: 'RO',
  iasi: 'RO',
  budapest: 'HU',
  athens: 'GR',
  thessaloniki: 'GR',
  sofia: 'BG',
  plovdiv: 'BG',
  zagreb: 'HR',
  belgrade: 'RS',
  'novi sad': 'RS',
  ljubljana: 'SI',
  bratislava: 'SK',
  vilnius: 'LT',
  riga: 'LV',
  tallinn: 'EE',
  kyiv: 'UA',
  kiev: 'UA',
  lviv: 'UA',
  kharkiv: 'UA',
  odesa: 'UA',
  istanbul: 'TR',
  ankara: 'TR',
  izmir: 'TR',
  // --- Middle East & Africa ------------------------------------------------
  'tel aviv': 'IL',
  jerusalem: 'IL',
  haifa: 'IL',
  dubai: 'AE',
  'abu dhabi': 'AE',
  sharjah: 'AE',
  riyadh: 'SA',
  jeddah: 'SA',
  doha: 'QA',
  'kuwait city': 'KW',
  manama: 'BH',
  cairo: 'EG',
  alexandria: 'EG',
  giza: 'EG',
  casablanca: 'MA',
  rabat: 'MA',
  marrakech: 'MA',
  tangier: 'MA',
  fes: 'MA',
  algiers: 'DZ',
  oran: 'DZ',
  constantine: 'DZ',
  tunis: 'TN',
  sfax: 'TN',
  sousse: 'TN',
  lagos: 'NG',
  abuja: 'NG',
  nairobi: 'KE',
  mombasa: 'KE',
  johannesburg: 'ZA',
  'cape town': 'ZA',
  durban: 'ZA',
  pretoria: 'ZA',
  accra: 'GH',
  dakar: 'SN',
  // --- Asia-Pacific --------------------------------------------------------
  bangalore: 'IN',
  bengaluru: 'IN',
  mumbai: 'IN',
  delhi: 'IN',
  'new delhi': 'IN',
  hyderabad: 'IN',
  chennai: 'IN',
  pune: 'IN',
  kolkata: 'IN',
  gurgaon: 'IN',
  gurugram: 'IN',
  noida: 'IN',
  ahmedabad: 'IN',
  kochi: 'IN',
  jaipur: 'IN',
  chandigarh: 'IN',
  singapore: 'SG',
  tokyo: 'JP',
  osaka: 'JP',
  kyoto: 'JP',
  yokohama: 'JP',
  nagoya: 'JP',
  fukuoka: 'JP',
  beijing: 'CN',
  shanghai: 'CN',
  shenzhen: 'CN',
  guangzhou: 'CN',
  hangzhou: 'CN',
  chengdu: 'CN',
  'hong kong': 'HK',
  seoul: 'KR',
  busan: 'KR',
  taipei: 'TW',
  bangkok: 'TH',
  'chiang mai': 'TH',
  hanoi: 'VN',
  'ho chi minh city': 'VN',
  saigon: 'VN',
  'da nang': 'VN',
  jakarta: 'ID',
  bandung: 'ID',
  surabaya: 'ID',
  'kuala lumpur': 'MY',
  penang: 'MY',
  manila: 'PH',
  makati: 'PH',
  cebu: 'PH',
  'quezon city': 'PH',
  auckland: 'NZ',
  wellington: 'NZ',
  christchurch: 'NZ',
  // --- Latin America -------------------------------------------------------
  'sao paulo': 'BR',
  'rio de janeiro': 'BR',
  'belo horizonte': 'BR',
  brasilia: 'BR',
  'porto alegre': 'BR',
  curitiba: 'BR',
  recife: 'BR',
  florianopolis: 'BR',
  'buenos aires': 'AR',
  'mexico city': 'MX',
  monterrey: 'MX',
  'santiago de chile': 'CL', // bare `santiago` omitted — see rule 4 and ES above

  bogota: 'CO',
  medellin: 'CO',
  lima: 'PE',
  montevideo: 'UY',
  'panama city': 'PA',
};

/**
 * Physical-location model — barrel.
 *
 *   gazetteer.ts  city / subdivision → ISO-2 dictionary (the curated asset)
 *   resolve.ts    resolveJobCountry — free-text label → ISO-2 | null
 *
 * Distinct from src/eligibility/, which answers "who may take this job".
 * This answers "where does the job sit" — the axis the visa-sponsored country
 * gate filters on. See ARCHITECTURE.md §4d.
 */
export { resolveJobCountry } from './resolve';
export { CITY_BY_LABEL, SUBDIVISION_BY_LABEL } from './gazetteer';

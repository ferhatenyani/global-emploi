import type { AtsCompany } from './types';

/**
 * ════════════════════════════════════════════════════════════════════════════
 *  EDIT THIS LIST to control which companies the ATS source pulls from.
 * ════════════════════════════════════════════════════════════════════════════
 *
 * Each entry is one company on one ATS provider. The `slug` is the board token
 * in that provider's public URL — find it by opening the company's careers page
 * and looking at the hosted job-board URL:
 *
 *   greenhouse → boards.greenhouse.io/{slug}        e.g. "stripe"
 *   lever      → jobs.lever.co/{slug}               e.g. "spotify"
 *   ashby      → jobs.ashbyhq.com/{slug}            e.g. "notion"  (case-sensitive!)
 *
 * One bad/removed slug just logs a warning and is skipped — it never breaks the
 * run — so it's safe to keep a long list and prune later. The weekly
 * `npm run probe:ats` guard goes red on any dead/empty slug.
 *
 * ── ELIGIBILITY IS CURATION (two routes to the audience) ────────────────────
 * ATS feeds never state who may take a job (no visa/region field), so eligibility
 * for this source is asserted per employer via the optional `eligibility` hint.
 * There are TWO routes by which a job reaches the Maghreb audience (§4c):
 *
 *   eligibility: { visaSponsor: true }   on-site/hybrid roles → visa 'sponsored'
 *                                        ⇒ eligible (the employer relocates hires,
 *                                        location-independent). RELOCATION route.
 *   eligibility: { regions: ['EMEA'] }   remote roles open to that supra-region
 *                                        ⇒ eligible when the audience overlaps it.
 *                                        REGION-OPEN REMOTE route.
 *   eligibility: { countries: ['FR'] }   remote roles open to those ISO-2 countries
 *                                        (only eligible if the audience is in them).
 *   eligibility: { globalRemote: true }  remote roles → worldwide (use SPARINGLY —
 *                                        most "remote" is region-locked).
 *
 * `visaSponsor` is a COMPANY-LEVEL assertion, not a per-posting guarantee — pick
 * employers that are well-known, established visa sponsors. A `regions`/`countries`
 * assertion claims the company's REMOTE roles are open to candidates there; it is
 * also a curated judgment, not a per-posting guarantee. A company with no hint
 * contributes 'unknown' rows (kept, never dropped, surfaced as "may require visa").
 *
 * All slugs below were probed live on 2026-06-30 (valid + non-empty inventory).
 * Note on the audience: regions ['AFRICA','MENA','EMEA'] — so an EMEA assertion is
 * what makes a francophone/European remote role eligible for the North-African
 * audience (a `countries:['FR']` assertion would NOT — FR is not an audience
 * country — it only helps audiences inside those countries). Tune coverage by
 * editing this list, never the eligibility contract (ats/shared.ts).
 */
export const ATS_COMPANIES: AtsCompany[] = [
  // ── Global visa sponsors (RELOCATION route) ────────────────────────────────
  // Large on-site/hybrid footprints + established foreign-worker programs. Their
  // on-site/hybrid roles → 'sponsored' (eligible, location-independent). All are
  // well-known, venture-backed US employers that appear in H-1B/LCA disclosures.
  { provider: 'greenhouse', slug: 'stripe', name: 'Stripe', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'databricks', name: 'Databricks', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'datadog', name: 'Datadog', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'airbnb', name: 'Airbnb', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'coinbase', name: 'Coinbase', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'reddit', name: 'Reddit', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'figma', name: 'Figma', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'cloudflare', name: 'Cloudflare', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'robinhood', name: 'Robinhood', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'asana', name: 'Asana', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'brex', name: 'Brex', eligibility: { visaSponsor: true } },
  { provider: 'greenhouse', slug: 'discord', name: 'Discord', eligibility: { visaSponsor: true } },
  { provider: 'lever', slug: 'spotify', name: 'Spotify', eligibility: { visaSponsor: true } },
  { provider: 'ashby', slug: 'notion', name: 'Notion', eligibility: { visaSponsor: true } },
  { provider: 'ashby', slug: 'ramp', name: 'Ramp', eligibility: { visaSponsor: true } },

  // ── Francophone / France-based (REGION-OPEN REMOTE route) ───────────────────
  // French scale-ups: language + diaspora advantage for North-African candidates,
  // and strong FR↔Maghreb dev-hiring ties. We assert their REMOTE roles are open
  // across EMEA (which covers the audience). On-site Paris roles stay 'unknown'
  // (no blanket visa-sponsor claim for these). Verified slugs only.
  { provider: 'greenhouse', slug: 'doctolib', name: 'Doctolib', eligibility: { regions: ['EMEA'] } },
  { provider: 'greenhouse', slug: 'dataiku', name: 'Dataiku', eligibility: { regions: ['EMEA'] } },
  { provider: 'greenhouse', slug: 'mirakl', name: 'Mirakl', eligibility: { regions: ['EMEA'] } },
  { provider: 'lever', slug: 'qonto', name: 'Qonto', eligibility: { regions: ['EMEA'] } },
  { provider: 'lever', slug: 'swile', name: 'Swile', eligibility: { regions: ['EMEA'] } },
  { provider: 'lever', slug: '360learning', name: '360Learning', eligibility: { regions: ['EMEA'] } },
  { provider: 'ashby', slug: 'alan', name: 'Alan', eligibility: { regions: ['EMEA'] } },
  { provider: 'ashby', slug: 'pennylane', name: 'Pennylane', eligibility: { regions: ['EMEA'] } },

  // ── EMEA / remote-friendly (REGION-OPEN REMOTE route) ───────────────────────
  // Distributed / remote-first employers that genuinely hire across EMEA. Their
  // remote roles → eligible for the audience via the EMEA overlap; on-site roles
  // stay 'unknown'. (Kept to EMEA, not globalRemote, on purpose — conservative.)
  { provider: 'greenhouse', slug: 'gitlab', name: 'GitLab', eligibility: { regions: ['EMEA'] } },
  { provider: 'greenhouse', slug: 'remotecom', name: 'Remote.com', eligibility: { regions: ['EMEA'] } },
  { provider: 'greenhouse', slug: 'elastic', name: 'Elastic', eligibility: { regions: ['EMEA'] } },
  { provider: 'greenhouse', slug: 'mozilla', name: 'Mozilla', eligibility: { regions: ['EMEA'] } },
];

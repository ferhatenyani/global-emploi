import type { SourceName } from '../types';
import type { SourceFetcher } from './types';
import { jobBankSource } from './jobbank';
import { jobicySource } from './jobicy';
import { himalayasSource } from './himalayas';
import { arbeitnowSource } from './arbeitnow';
import { remotiveSource } from './remotive';
import { remoteOkSource } from './remoteok';
import { atsSource } from './ats';

/** All registered sources. Add a source here and nothing else needs to know. */
export const SOURCES: Record<SourceName, SourceFetcher> = {
  job_bank: jobBankSource,
  jobicy: jobicySource,
  himalayas: himalayasSource,
  arbeitnow: arbeitnowSource,
  remotive: remotiveSource,
  remoteok: remoteOkSource,
  ats: atsSource,
};

/**
 * The sources `fetch:all` actually runs. The others stay registered in SOURCES
 * (and runnable individually via their fetch:<source> scripts) but dormant —
 * re-enable one by adding its name back here. Park ≠ delete.
 */
export const ACTIVE_SOURCE_NAMES: SourceName[] = [
  'remotive',
  'remoteok',
  'himalayas',
  'jobicy',
  // Visa-sponsored route (ARCHITECTURE §4c). ats = curated visa-sponsoring
  // employers (the bulk of eligible on-site-abroad inventory); arbeitnow runs its
  // server-side ?visa_sponsorship=true view. Both emit eligibility.visa='sponsored'.
  'ats',
  'arbeitnow',
  // Canada Job Bank's foreign-candidate view (ARCHITECTURE.md 4f). Re-activated
  // 2026-08-24 on a NEW route: the old open-data CSV was parked for having no
  // visa signal, while the fglo=1 feed carries a per-posting one — the employer
  // declaring it accepts candidates with or without a Canadian work permit.
  // Emits eligibility.visa='sponsored' with country CA, a sponsor destination.
  'job_bank',
];

/** The active sources, in ACTIVE_SOURCE_NAMES order. Used by fetch:all. */
export function getActiveSources(): SourceFetcher[] {
  return ACTIVE_SOURCE_NAMES.map((name) => SOURCES[name]);
}

export function getSource(name: SourceName): SourceFetcher {
  return SOURCES[name];
}

export type { SourceFetcher } from './types';

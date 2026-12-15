import type { SourceName } from '@jobmarket/types';

export const SOURCE_LABELS: Record<SourceName, string> = {
  job_bank: 'Job Bank',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  remotive: 'Remotive',
  remoteok: 'RemoteOK',
  ats: 'ATS',
};

/** Long form for headers and drawers ("ATS · Greenhouse/Lever/Ashby"). */
export const SOURCE_LABELS_LONG: Record<SourceName, string> = {
  ...SOURCE_LABELS,
  job_bank: 'Job Bank Canada',
  ats: 'ATS · Greenhouse/Lever/Ashby',
};

// Admin-visible sources. job_bank is registered in the pipeline but never wrote
// a row, so it's excluded here to keep pickers and source filters honest.
// Re-add the day it starts writing.
export const ALL_SOURCE_NAMES: SourceName[] = [
  'jobicy',
  'himalayas',
  'arbeitnow',
  'remotive',
  'remoteok',
  'ats',
];

/**
 * Deterministic accent hue per source so badges, monograms and sparklines
 * carry the same visual identity across screens. We avoid red/orange/green
 * because those are reserved for status semantics.
 */
const SOURCE_HUE: Record<SourceName, number> = {
  job_bank: 196, // teal/cyan
  jobicy: 332, // pink
  himalayas: 250, // indigo
  arbeitnow: 212, // sky blue
  remotive: 285, // purple
  remoteok: 232, // royal blue
  ats: 178, // turquoise
};

export function sourceHue(name: SourceName): number {
  return SOURCE_HUE[name] ?? 220;
}

export function sourceMonogram(name: SourceName): string {
  const label = SOURCE_LABELS[name];
  const parts = label.split(/[\s·/]+/).filter(Boolean);
  const initials = parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '').join('');
  return initials || '?';
}

import type { SourceHealth, SourceName } from '@jobmarket/types';
import { JOBS } from './jobs';
import { makeRng } from '../lib/prng';

const SOURCE_META: Record<SourceName, { label: string; rateLimitCaption: string | null }> = {
  job_bank: { label: 'Job Bank Canada', rateLimitCaption: 'CSV mensuel · pas de quota' },
  jobicy: { label: 'Jobicy', rateLimitCaption: 'API publique · raisonnable' },
  himalayas: { label: 'Himalayas', rateLimitCaption: 'API publique · ~60 req/min' },
  arbeitnow: { label: 'Arbeitnow', rateLimitCaption: 'API publique · 100 req/min' },
  remotive: { label: 'Remotive', rateLimitCaption: 'API publique · sans quota strict' },
  remoteok: { label: 'RemoteOK', rateLimitCaption: 'API publique · UA requis' },
  ats: { label: 'ATS · Greenhouse/Lever/Ashby', rateLimitCaption: 'Par tableau d\'offres' },
};

export function buildSources(seed = 37): SourceHealth[] {
  const rng = makeRng(seed);
  const now = Date.parse('2026-06-25T09:00:00.000Z');
  const out: SourceHealth[] = [];

  (Object.keys(SOURCE_META) as SourceName[]).forEach((name, idx) => {
    const meta = SOURCE_META[name];
    const jobsActive = JOBS.filter((j) => j.source_name === name && j.status === 'active').length;
    const jobsForSource = JOBS.filter((j) => j.source_name === name).length;
    const enabled = !(name === 'job_bank' && rng.chance(0.2));
    const lastRunAt = new Date(now - rng.int(15, 24 * 60) * 60 * 1000).toISOString();
    const lastSuccessAt = lastRunAt;
    let status: SourceHealth['status'] = 'healthy';
    let lastErrorAt: string | null = null;
    let lastErrorMessage: string | null = null;
    if (!enabled) status = 'paused';
    else if (idx === 3 && rng.chance(0.6)) {
      status = 'degraded';
      lastErrorAt = new Date(Date.parse(lastRunAt) - rng.int(60, 3600) * 1000).toISOString();
      lastErrorMessage = 'HTTP 429 — Too Many Requests (backoff appliqué)';
    } else if (idx === 7 && rng.chance(0.4)) {
      status = 'down';
      lastErrorAt = new Date(Date.parse(lastRunAt) - rng.int(60, 3600) * 1000).toISOString();
      lastErrorMessage = 'Connection reset by peer';
    }

    out.push({
      name,
      label: meta.label,
      enabled,
      status,
      lastRunAt,
      lastSuccessAt: status === 'down' ? new Date(Date.parse(lastRunAt) - 3600 * 1000).toISOString() : lastSuccessAt,
      lastErrorAt,
      lastErrorMessage,
      jobsFetchedLastRun: Math.max(0, jobsForSource - rng.int(0, 4)),
      jobsActive,
      avgRunDurationMs: rng.int(400, 6800),
      rateLimitCaption: meta.rateLimitCaption,
    });
  });

  return out;
}

export const SOURCES: SourceHealth[] = buildSources();

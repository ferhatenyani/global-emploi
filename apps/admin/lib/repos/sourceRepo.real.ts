import type { SourceHealth, SourceName } from '@jobmarket/types';
import type { IngestionDayPoint, SourceRepo, SourceRunHistoryEntry } from '@jobmarket/mock';
import { createClient } from '@/lib/supabase/client';

// One row out of `public.source_health_v` (the DISTINCT ON wrapper over
// `ingestion_runs`). Column shape mirrors the base table 1:1 — see
// supabase/migrations/0019_source_health_v.sql.
interface SourceHealthRow {
  source_name: SourceName;
  status: 'ok' | 'skipped' | 'error';
  fetched: number;
  valid: number;
  invalid: number;
  inserted: number;
  updated: number;
  expired: number;
  duration_ms: number;
  message: string | null;
  last_run_at: string;
}

// Static metadata that the DB doesn't carry. The label is the same string the
// dashboard pulls from `app/_lib/source-meta` — duplicated here on purpose so
// the lib/repos layer doesn't reach into app/.
// Active admin-visible sources. job_bank is excluded on purpose — it's
// registered in the pipeline but never wrote a row, so surfacing it as a
// "0 offres" card in the admin is pure noise. Re-add here the day it starts
// writing.
const SOURCE_LABELS_LONG: Partial<Record<SourceName, string>> = {
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  remotive: 'Remotive',
  remoteok: 'RemoteOK',
  ats: 'ATS · Greenhouse/Lever/Ashby',
};

const RATE_LIMIT_CAPTIONS: Partial<Record<SourceName, string | null>> = {
  jobicy: 'API publique · raisonnable',
  himalayas: 'API publique · ~60 req/min',
  arbeitnow: 'API publique · 100 req/min',
  remotive: 'API publique · sans quota strict',
  remoteok: 'API publique · UA requis',
  ats: "Par tableau d'offres",
};

const ALL_SOURCE_NAMES: SourceName[] = [
  'jobicy',
  'himalayas',
  'arbeitnow',
  'remotive',
  'remoteok',
  'ats',
];

function mapStatus(row: SourceHealthRow): SourceHealth['status'] {
  switch (row.status) {
    case 'ok':
      return 'healthy';
    case 'error':
      return 'down';
    case 'skipped':
      // 'skipped' = source disabled or missing config; surface as paused so the
      // UI tile doesn't claim healthy.
      return 'paused';
  }
}

function rowToHealth(row: SourceHealthRow, jobsActive: number): SourceHealth {
  const status = mapStatus(row);
  return {
    name: row.source_name,
    label: SOURCE_LABELS_LONG[row.source_name] ?? row.source_name,
    enabled: row.status !== 'skipped',
    status,
    lastRunAt: row.last_run_at,
    lastSuccessAt: row.status === 'ok' ? row.last_run_at : null,
    lastErrorAt: row.status === 'error' ? row.last_run_at : null,
    lastErrorMessage: row.status === 'error' ? row.message : null,
    jobsFetchedLastRun: row.fetched,
    jobsActive,
    avgRunDurationMs: row.duration_ms,
    rateLimitCaption: RATE_LIMIT_CAPTIONS[row.source_name] ?? null,
  };
}

// Synthesize a "no run yet" row for a registered source the view doesn't have.
// Keeps the UI shape stable (always 9 cards) instead of showing partial data
// when a source hasn't ingested since the table was created.
function placeholder(name: SourceName, jobsActive: number): SourceHealth {
  return {
    name,
    label: SOURCE_LABELS_LONG[name] ?? name,
    enabled: false,
    status: 'paused',
    lastRunAt: null,
    lastSuccessAt: null,
    lastErrorAt: null,
    lastErrorMessage: null,
    jobsFetchedLastRun: 0,
    jobsActive,
    avgRunDurationMs: null,
    rateLimitCaption: RATE_LIMIT_CAPTIONS[name] ?? null,
  };
}

async function fetchJobsActiveBySource(): Promise<Record<SourceName, number>> {
  const supabase = createClient();
  const counts = {} as Record<SourceName, number>;
  for (const name of ALL_SOURCE_NAMES) counts[name] = 0;

  // One round-trip aggregate via the jobs_active_by_source RPC (migration 0026).
  // Replaces an N-query fan-out (one head-count per source) that re-traversed
  // jobs_source_status_idx on every dashboard load. The RPC is admin-gated
  // (is_admin()) and returns (source_name, n) for every active source.
  const { data, error } = await supabase.rpc('jobs_active_by_source');
  if (error) {
    // Don't fail the whole dashboard on a single missing aggregate.
    console.warn('[sourceRepo] jobs_active_by_source failed:', error.message);
    return counts;
  }
  for (const row of (data ?? []) as Array<{ source_name: SourceName; n: number | string }>) {
    const n = typeof row.n === 'number' ? row.n : Number(row.n);
    counts[row.source_name] = Number.isFinite(n) ? n : 0;
  }
  return counts;
}

export const sourceRepo: SourceRepo = {
  async list(): Promise<SourceHealth[]> {
    const supabase = createClient();
    const [{ data, error }, jobsActive] = await Promise.all([
      supabase.from('source_health_v').select('*'),
      fetchJobsActiveBySource(),
    ]);
    if (error) throw new Error(error.message);

    const byName = new Map<SourceName, SourceHealthRow>();
    for (const row of (data ?? []) as unknown as SourceHealthRow[]) {
      byName.set(row.source_name, row);
    }

    return ALL_SOURCE_NAMES.map((name) => {
      const row = byName.get(name);
      const active = jobsActive[name] ?? 0;
      return row ? rowToHealth(row, active) : placeholder(name, active);
    });
  },

  async byName(name: SourceName): Promise<SourceHealth | null> {
    const supabase = createClient();
    const [{ data, error }, jobsActive] = await Promise.all([
      supabase.from('source_health_v').select('*').eq('source_name', name).maybeSingle(),
      (async () => {
        const { count } = await supabase
          .from('jobs')
          .select('fingerprint', { count: 'exact', head: true })
          .eq('source_name', name)
          .eq('status', 'active');
        return count ?? 0;
      })(),
    ]);
    if (error) throw new Error(error.message);
    if (!data) return placeholder(name, jobsActive);
    return rowToHealth(data as unknown as SourceHealthRow, jobsActive);
  },

  // Pipeline lives in GitHub Actions / cron; there is no "trigger" RPC and no
  // `source_overrides` table to flip `enabled`. Fail fast so the admin UI
  // surfaces a clear error instead of pretending the action took effect.
  // See FRONTEND_WIRING.md step 4 ("sourceRepo.triggerRun and setEnabled are mock-only").
  async setEnabled(_name: SourceName, _enabled: boolean): Promise<SourceHealth> {
    throw new Error(
      "Activation/pause d'une source n'est pas encore disponible (config gérée dans le pipeline).",
    );
  },

  async triggerRun(_name: SourceName): Promise<SourceHealth> {
    throw new Error(
      'Lancement manuel non disponible : le pipeline est planifié toutes les 8 h via GitHub Actions.',
    );
  },

  // Last N runs of one source from ingestion_runs (migration 0012). Admins read
  // this table directly via RLS; no RPC needed.
  async runsFor(name: SourceName, limit = 20): Promise<SourceRunHistoryEntry[]> {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('ingestion_runs')
      .select(
        'id,run_id,source_name,status,fetched,valid,inserted,updated,expired,duration_ms,message,created_at',
      )
      .eq('source_name', name)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []).map((r) => {
      const row = r as {
        id: number;
        status: 'ok' | 'skipped' | 'error';
        fetched: number;
        valid: number;
        inserted: number;
        updated: number;
        expired: number;
        duration_ms: number;
        message: string | null;
        created_at: string;
      };
      return {
        id: `run-${row.id}`,
        startedAt: row.created_at,
        durationMs: row.duration_ms,
        status: row.status,
        fetched: row.fetched,
        valid: row.valid,
        inserted: row.inserted,
        updated: row.updated,
        expired: row.expired,
        message: row.message,
      };
    });
  },

  // Per-day total of valid rows ingested across all sources for the last N
  // days. Aggregation runs client-side — the dataset is at most ~9 sources ×
  // 3 runs/day × 30 days = ~810 rows, well within a single PostgREST call.
  async dailyIngestion(days = 30): Promise<IngestionDayPoint[]> {
    const supabase = createClient();
    const since = new Date(Date.now() - days * 24 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from('ingestion_runs')
      .select('valid,created_at')
      .gte('created_at', since)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);

    const bucket = new Map<string, number>();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 3600 * 1000);
      bucket.set(dayKey(d), 0);
    }
    for (const row of (data ?? []) as { valid: number; created_at: string }[]) {
      const key = dayKey(new Date(row.created_at));
      if (bucket.has(key)) bucket.set(key, (bucket.get(key) ?? 0) + (row.valid ?? 0));
    }
    return Array.from(bucket.entries()).map(([date, value]) => ({ date, value }));
  },
};

function dayKey(d: Date): string {
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

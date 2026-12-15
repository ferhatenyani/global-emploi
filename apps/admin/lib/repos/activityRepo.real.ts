import type { ActivityEntry, ActivityKind, Pagination, SourceName } from '@jobmarket/types';
import type { ActivityRepo } from '@jobmarket/mock';
import { createClient } from '@/lib/supabase/client';
import { capLen, escapeOrToken, FILTER_LIMITS } from './_postgrest';

interface IngestionRunRow {
  id: number;
  run_id: string;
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
  created_at: string;
}

const SOURCE_LABELS_LONG: Record<SourceName, string> = {
  job_bank: 'Job Bank Canada',
  jobicy: 'Jobicy',
  himalayas: 'Himalayas',
  arbeitnow: 'Arbeitnow',
  remotive: 'Remotive',
  remoteok: 'RemoteOK',
  ats: 'ATS · Greenhouse/Lever/Ashby',
};

function mapKind(status: IngestionRunRow['status']): ActivityKind {
  switch (status) {
    case 'ok':
      return 'source_run_completed';
    case 'error':
      return 'source_run_failed';
    case 'skipped':
      // A skipped run is a non-action; we surface it as "started" so the feed
      // still records that the pipeline considered the source.
      return 'source_run_started';
  }
}

function buildMessage(row: IngestionRunRow, label: string): string {
  switch (row.status) {
    case 'ok':
      return `Source ${label} terminée : ${row.inserted} ajoutées, ${row.updated} mises à jour, ${row.expired} expirées.`;
    case 'error':
      return row.message
        ? `Source ${label} en erreur — ${row.message}`
        : `Source ${label} en erreur.`;
    case 'skipped':
      return row.message
        ? `Source ${label} ignorée — ${row.message}`
        : `Source ${label} ignorée.`;
  }
}

function rowToEntry(row: IngestionRunRow): ActivityEntry {
  const label = SOURCE_LABELS_LONG[row.source_name] ?? row.source_name;
  return {
    id: `run-${row.id}`,
    kind: mapKind(row.status),
    actorId: null,
    actorLabel: 'Pipeline',
    targetLabel: label,
    message: buildMessage(row, label),
    createdAt: row.created_at,
  };
}

// Reverse-map UI `ActivityKind` filter → the ingestion_runs.status values that
// produce that kind. Activity kinds we don't back from this table (user_*,
// notification_*, admin_*) match nothing.
function statusForKind(kind: ActivityKind): IngestionRunRow['status'] | null {
  switch (kind) {
    case 'source_run_completed':
      return 'ok';
    case 'source_run_failed':
      return 'error';
    case 'source_run_started':
      return 'skipped';
    default:
      return null;
  }
}

export const activityRepo: ActivityRepo = {
  async list(args = {}): Promise<Pagination<ActivityEntry>> {
    const filters = args.filters;
    const page = Math.max(1, args.page ?? 1);
    const pageSize = Math.min(FILTER_LIMITS.PAGE_SIZE_MAX, args.pageSize ?? 20);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    // A filter on a kind we don't back from ingestion_runs (e.g. 'user_signup')
    // would return an empty page anyway — short-circuit so we don't shoot a
    // pointless head request.
    if (filters?.kind) {
      const status = statusForKind(filters.kind);
      if (status === null) {
        return { items: [], total: 0, page, pageSize, hasMore: false };
      }
    }
    // actorId filter has no analogue here (pipeline runs are systemic).
    if (filters?.actorId) {
      return { items: [], total: 0, page, pageSize, hasMore: false };
    }

    const supabase = createClient();
    let q = supabase
      .from('ingestion_runs')
      .select(
        'id,run_id,source_name,status,fetched,valid,invalid,inserted,updated,expired,duration_ms,message,created_at',
        { count: 'exact' },
      );

    if (filters?.kind) {
      const status = statusForKind(filters.kind);
      if (status) q = q.eq('status', status);
    }
    if (filters?.query) {
      // Match against source_name or the run's free-text message.
      const esc = escapeOrToken(capLen(filters.query, FILTER_LIMITS.QUERY_MAX_CHARS));
      if (esc) q = q.or(`source_name.ilike.%${esc}%,message.ilike.%${esc}%`);
    }

    q = q.order('created_at', { ascending: false }).range(from, to);

    const { data, error, count } = await q;
    if (error) throw new Error(error.message);

    const items = (data ?? []).map((row) => rowToEntry(row as unknown as IngestionRunRow));
    const total = count ?? items.length;
    return {
      items,
      total,
      page,
      pageSize,
      hasMore: from + items.length < total,
    };
  },
};

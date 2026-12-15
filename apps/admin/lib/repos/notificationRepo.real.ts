import type { Notification, NotificationStatus, Pagination } from '@jobmarket/types';
import type { NotificationRepo } from '@jobmarket/mock';
import { createClient } from '@/lib/supabase/client';

// Mirrors apps/web/lib/repos/notificationRepo.real.ts on purpose — same DB,
// same projection, same status mapping. The only difference is that the
// admin app expects to read across users (RLS policy "admins read all
// notifications" from migration 0002 lifts the per-owner gate when
// auth.uid()'s profile.role = 'admin'). Since 0030 dropped the FK to `jobs`,
// job details are hydrated by a follow-up query on `jobs` and merged with
// the snapshot columns — see fetchJobPreviews / resolveJob below.
interface NotificationRow {
  id: string;
  user_id: string;
  job_fingerprint: string;
  channel: 'email' | 'whatsapp';
  status: 'pending' | 'sent' | 'failed';
  error: string | null;
  sent_at: string | null;
  created_at: string;
  read_at: string | null;
  job_title: string | null;
  job_source_url: string | null;
}

interface JobPreview {
  title: string;
  company: string | null;
  city: string | null;
  country: string | null;
  contract_type: string | null;
  is_remote: string | null;
}

const SELECT_COLS =
  'id,user_id,job_fingerprint,channel,status,error,sent_at,created_at,read_at,' +
  'job_title,job_source_url';

const JOB_SELECT_COLS = 'fingerprint,title,company,city,country,contract_type,is_remote';

const CONTRACT_LABELS: Record<string, string> = {
  full_time: 'CDI',
  part_time: 'Temps partiel',
  contract: 'Contrat',
  internship: 'Stage',
  temporary: 'CDD',
  other: 'Autre',
};

function mapStatus(row: Pick<NotificationRow, 'status' | 'read_at'>): NotificationStatus {
  if (row.status === 'sent' && row.read_at) return 'read';
  return row.status === 'pending' ? 'queued' : row.status;
}

function synthesizeSubject(job: JobPreview | null): string {
  if (!job) return 'Nouvelle offre correspondant à votre profil';
  if (job.company) return `Nouvelle offre : ${job.title} chez ${job.company}`;
  return `Nouvelle offre : ${job.title}`;
}

function synthesizePreview(job: JobPreview | null): string {
  if (!job) return '';
  const parts: string[] = [];
  if (job.is_remote === 'remote') parts.push('Télétravail');
  else if (job.city) parts.push(job.city);
  else if (job.country) parts.push(job.country);
  if (job.contract_type) {
    parts.push(CONTRACT_LABELS[job.contract_type] ?? job.contract_type);
  }
  return parts.join(' · ');
}

async function fetchJobPreviews(
  supabase: ReturnType<typeof createClient>,
  fingerprints: string[],
): Promise<Map<string, JobPreview>> {
  const map = new Map<string, JobPreview>();
  if (fingerprints.length === 0) return map;
  const { data, error } = await supabase
    .from('jobs')
    .select(JOB_SELECT_COLS)
    .in('fingerprint', fingerprints);
  if (error) throw new Error(error.message);
  for (const row of (data ?? []) as Array<JobPreview & { fingerprint: string }>) {
    map.set(row.fingerprint, {
      title: row.title,
      company: row.company,
      city: row.city,
      country: row.country,
      contract_type: row.contract_type,
      is_remote: row.is_remote,
    });
  }
  return map;
}

function resolveJob(row: NotificationRow, live: Map<string, JobPreview>): JobPreview | null {
  const hit = live.get(row.job_fingerprint);
  if (hit) return hit;
  if (row.job_title) {
    return {
      title: row.job_title,
      company: null,
      city: null,
      country: null,
      contract_type: null,
      is_remote: null,
    };
  }
  return null;
}

function toNotification(row: NotificationRow, job: JobPreview | null): Notification {
  return {
    id: row.id,
    userId: row.user_id,
    channel: row.channel,
    status: mapStatus(row),
    kind: 'job_match',
    subject: synthesizeSubject(job),
    preview: synthesizePreview(job),
    jobIds: [row.job_fingerprint],
    createdAt: row.created_at,
    sentAt: row.sent_at,
    readAt: row.read_at,
    errorMessage: row.error,
  };
}

export interface AdminNotificationStats {
  byStatus: Record<NotificationStatus, number>;
  byChannel: Record<'email' | 'whatsapp', number>;
  sent24h: number;
  failed24h: number;
  read24h: number;
  total: number;
  /** Percentage (0-100). sent / total, or 100 when total is 0. */
  deliveryRate: number;
}

export interface AdminNotificationRepo extends NotificationRepo {
  stats(): Promise<AdminNotificationStats>;
}

export const notificationRepo: AdminNotificationRepo = {
  async list(args = {}) {
    const filters = args.filters ?? {};
    const page = Math.max(1, args.page ?? 1);
    const pageSize = args.pageSize ?? 20;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const supabase = createClient();
    let q = supabase.from('notifications').select(SELECT_COLS, { count: 'exact' });

    if (filters.userId) q = q.eq('user_id', filters.userId);
    if (filters.channel) q = q.eq('channel', filters.channel);
    if (filters.status) {
      // Reverse the queued → pending mapping for the filter.
      if (filters.status === 'queued') q = q.eq('status', 'pending');
      else if (filters.status === 'read') q = q.eq('status', 'sent').not('read_at', 'is', null);
      else q = q.eq('status', filters.status);
    }
    if (filters.unreadOnly) q = q.is('read_at', null);
    if (filters.createdSince) q = q.gte('created_at', filters.createdSince);

    q = q.order('created_at', { ascending: false }).range(from, to);

    const { data, error, count } = await q;
    if (error) throw new Error(error.message);

    const rows = (data ?? []) as unknown as NotificationRow[];
    const fps = [...new Set(rows.map((r) => r.job_fingerprint))];
    const jobs = await fetchJobPreviews(supabase, fps);
    const items = rows.map((row) => toNotification(row, resolveJob(row, jobs)));
    const total = count ?? items.length;
    return {
      items,
      total,
      page,
      pageSize,
      hasMore: from + items.length < total,
    } satisfies Pagination<Notification>;
  },

  async byId(id) {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('notifications')
      .select(SELECT_COLS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    const row = data as unknown as NotificationRow;
    const jobs = await fetchJobPreviews(supabase, [row.job_fingerprint]);
    return toNotification(row, resolveJob(row, jobs));
  },

  // The notification worker owns send/retry on its own schedule. Surfacing
  // a manual retry from the admin UI would race the worker and double-send.
  async retry() {
    throw new Error("Réessai depuis l'admin non disponible (à venir).");
  },
  async send() {
    throw new Error("Envoi manuel depuis l'admin non disponible (réservé au worker).");
  },

  // markRead is an end-user affordance; admins reading another user's mail
  // and ticking it as "read" silently is the kind of thing we don't want.
  async markRead() {
    throw new Error("Action côté utilisateur uniquement.");
  },

  async stats() {
    const supabase = createClient();
    // Single aggregate query in Postgres (migration 0036). Replaces the previous
    // 6-round-trip fan-out that scanned `notifications` head-only per counter —
    // wrong at scale (each head count was independent) and slow on the free tier.
    const { data, error } = await supabase.rpc('notification_stats').maybeSingle();
    if (error) throw new Error(error.message);
    const row = (data ?? {}) as {
      total?: number | string;
      queued?: number | string;
      sent?: number | string;
      failed?: number | string;
      read?: number | string;
      email?: number | string;
      whatsapp?: number | string;
      sent_24h?: number | string;
      failed_24h?: number | string;
      read_24h?: number | string;
    };
    // Postgres returns bigints as strings via PostgREST; coerce defensively.
    const n = (v: number | string | undefined): number =>
      typeof v === 'number' ? v : v ? Number(v) : 0;

    const byStatus: Record<NotificationStatus, number> = {
      queued: n(row.queued),
      sent: n(row.sent),
      failed: n(row.failed),
      read: n(row.read),
    };
    const byChannel: Record<'email' | 'whatsapp', number> = {
      email: n(row.email),
      whatsapp: n(row.whatsapp),
    };
    return {
      byStatus,
      byChannel,
      sent24h: n(row.sent_24h),
      failed24h: n(row.failed_24h),
      read24h: n(row.read_24h),
      total: n(row.total),
      deliveryRate: (() => {
        const total = n(row.total);
        return total === 0 ? 100 : (n(row.sent) / total) * 100;
      })(),
    };
  },
};

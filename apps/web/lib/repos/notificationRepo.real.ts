import type { Notification, NotificationStatus, Pagination } from '@jobmarket/types';
import type { NotificationRepo } from '@jobmarket/mock';
import { createClient } from '@/lib/supabase/client';
import { FILTER_LIMITS } from './_postgrest';

// The worker (migration 0007/0030) writes one row per (user, job) with
// `channel='email'` and `status` in pending|sent|failed. 0030 dropped the FK
// to `jobs` so a notification outlives its job, and added the two snapshot
// columns (job_title, job_source_url) that render pruned rows. Live job
// details (company, city, contract_type…) are looked up in a second query
// against `jobs` and merged in — see `hydrate` below.
interface NotificationRow {
  id: string;
  user_id: string;
  job_fingerprint: string;
  channel: 'email' | 'whatsapp';
  status: 'pending' | 'sent' | 'failed';
  error: string | null;
  sent_at: string | null;
  read_at: string | null;
  created_at: string;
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
  'id,user_id,job_fingerprint,channel,status,error,sent_at,read_at,created_at,' +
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

// DB delivery statuses (pending|sent|failed) map onto the UI union, but the
// 'read' UI state is orthogonal — driven by read_at on the row, not by status.
function mapStatus(s: NotificationRow['status']): NotificationStatus {
  return s === 'pending' ? 'queued' : s;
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

// Fetch the live-job details for the fingerprints referenced by this page of
// notifications. Post-0030 notifications intentionally outlive their jobs, so
// this is a best-effort lookup: missing fingerprints fall back to the row's
// snapshot columns in `resolveJob` below. One extra RTT for ≤ page-size
// fingerprints against the `jobs` PK — cheap, and keeps notifications free of
// duplicated job fields (would grow the audit table on the 500MB tier).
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

// Live job wins (fresh company/city/etc); if the job was pruned, fall back to
// the snapshot (title only — that's all 0030 captures). Returns null only when
// both are missing, which shouldn't happen post-0030 (the snapshot is written
// at log time) but keeps subject synthesis defensive.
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
    status: mapStatus(row.status),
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

export const notificationRepo: NotificationRepo = {
  async list(args = {}) {
    const filters = args.filters ?? {};
    const page = Math.max(1, args.page ?? 1);
    const pageSize = Math.min(FILTER_LIMITS.PAGE_SIZE_MAX, args.pageSize ?? 20);
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const supabase = createClient();
    let q = supabase.from('notifications').select(SELECT_COLS, { count: 'exact' });

    if (filters.userId) q = q.eq('user_id', filters.userId);
    if (filters.channel) q = q.eq('channel', filters.channel);
    if (filters.status) {
      // UI union → DB status:
      //   'queued' → 'pending'; 'read' → status='sent' AND read_at IS NOT NULL
      //   'sent'   → status='sent' (both read and unread)
      //   'failed' → 'failed'
      if (filters.status === 'queued') q = q.eq('status', 'pending');
      else if (filters.status === 'read') q = q.eq('status', 'sent').not('read_at', 'is', null);
      else q = q.eq('status', filters.status);
    }
    if (filters.unreadOnly) {
      // Matches the UI's own "unread" definition (`!readAt`, regardless of
      // delivery status) so pending/failed rows the user hasn't opened still
      // show up under 'Non lues'. Backed by notifications_user_unread_idx
      // (partial index on read_at IS NULL, migration 0023).
      q = q.is('read_at', null);
    }
    if (filters.createdSince) q = q.gte('created_at', filters.createdSince);
    // kind has no DB column; filtering by kind is a no-op (every row is job_match).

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

  async markRead(id) {
    const supabase = createClient();
    const { error } = await supabase.rpc('mark_notification_read', { p_id: id });
    if (error) throw new Error(error.message);
    const fetched = await this.byId(id);
    if (!fetched) throw new Error(`notification ${id} not found`);
    return fetched;
  },

  async markAllRead() {
    const supabase = createClient();
    const { error } = await supabase.rpc('mark_all_notifications_read');
    if (error) throw new Error(error.message);
  },

  async unreadCount(userId) {
    const supabase = createClient();
    const { count, error } = await supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .is('read_at', null)
      .eq('user_id', userId);
    if (error) throw new Error(error.message);
    return count ?? 0;
  },

  // send/retry are owned by the notification worker (service-role), not the
  // browser. The interface keeps them so the mock and real shapes match.
  async send() {
    throw new Error('notificationRepo.send: not supported by Supabase backend (worker-only)');
  },
  async retry() {
    throw new Error('notificationRepo.retry: not supported by Supabase backend (worker-only)');
  },
};

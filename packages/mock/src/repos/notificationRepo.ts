import type { Notification, NotificationFilters, Pagination } from '@jobmarket/types';
import { NOTIFICATIONS } from '../data/notifications';
import { delay } from '../lib/latency';

const notifIndex: Map<string, Notification> = new Map(
  NOTIFICATIONS.map((n) => [n.id, structuredClone(n)]),
);

interface ListArgs {
  filters?: NotificationFilters;
  page?: number;
  pageSize?: number;
}

function applyFilters(filters: NotificationFilters | undefined): Notification[] {
  let pool = Array.from(notifIndex.values());
  if (!filters) return pool;
  if (filters.userId) pool = pool.filter((n) => n.userId === filters.userId);
  if (filters.channel) pool = pool.filter((n) => n.channel === filters.channel);
  if (filters.status) pool = pool.filter((n) => n.status === filters.status);
  if (filters.kind) pool = pool.filter((n) => n.kind === filters.kind);
  if (filters.query) {
    const q = filters.query.toLowerCase();
    pool = pool.filter(
      (n) =>
        n.subject.toLowerCase().includes(q) ||
        n.preview.toLowerCase().includes(q) ||
        (n.errorMessage?.toLowerCase().includes(q) ?? false),
    );
  }
  if (filters.unreadOnly) {
    pool = pool.filter((n) => !n.readAt);
  }
  if (filters.createdSince) {
    const t = Date.parse(filters.createdSince);
    if (Number.isFinite(t)) pool = pool.filter((n) => Date.parse(n.createdAt) >= t);
  }
  return pool;
}

export interface SendPayload {
  userId: string;
  channel: Notification['channel'];
  subject: string;
  preview: string;
  jobIds: string[];
  kind?: Notification['kind'];
}

export interface NotificationRepo {
  list(args?: ListArgs): Promise<Pagination<Notification>>;
  byId(id: string): Promise<Notification | null>;
  markRead(id: string): Promise<Notification>;
  markAllRead?(userId: string): Promise<void>;
  unreadCount?(userId: string): Promise<number>;
  send(payload: SendPayload): Promise<Notification>;
  retry(id: string): Promise<Notification>;
}

export const notificationRepo: NotificationRepo = {
  async list(args = {}) {
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;
    const pool = applyFilters(args.filters).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const start = (page - 1) * pageSize;
    const items = pool.slice(start, start + pageSize).map((n) => structuredClone(n));
    return delay({
      items,
      total: pool.length,
      page,
      pageSize,
      hasMore: start + pageSize < pool.length,
    });
  },

  async byId(id) {
    const n = notifIndex.get(id);
    return delay(n ? structuredClone(n) : null);
  },

  async markRead(id) {
    const n = notifIndex.get(id);
    if (!n) throw new Error(`notification ${id} not found`);
    n.status = 'read';
    n.readAt = new Date().toISOString();
    return delay(structuredClone(n));
  },

  async markAllRead(userId) {
    const now = new Date().toISOString();
    for (const n of notifIndex.values()) {
      if (n.userId === userId && !n.readAt) {
        n.readAt = now;
      }
    }
    return delay(undefined);
  },

  async unreadCount(userId) {
    let n = 0;
    for (const item of notifIndex.values()) {
      if (item.userId === userId && !item.readAt) n += 1;
    }
    return delay(n);
  },

  async send(payload) {
    const id = `n-${Math.random().toString(36).slice(2, 10)}`;
    const now = new Date().toISOString();
    const created: Notification = {
      id,
      userId: payload.userId,
      channel: payload.channel,
      status: 'sent',
      kind: payload.kind ?? 'job_match',
      subject: payload.subject,
      preview: payload.preview,
      jobIds: payload.jobIds,
      createdAt: now,
      sentAt: now,
      readAt: null,
      errorMessage: null,
    };
    notifIndex.set(id, created);
    return delay(structuredClone(created));
  },

  async retry(id) {
    const n = notifIndex.get(id);
    if (!n) throw new Error(`notification ${id} not found`);
    if (n.status === 'failed') {
      n.status = 'sent';
      n.sentAt = new Date().toISOString();
      n.errorMessage = null;
    }
    return delay(structuredClone(n));
  },
};

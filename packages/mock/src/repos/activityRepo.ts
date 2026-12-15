import type { ActivityEntry, ActivityFilters, Pagination } from '@jobmarket/types';
import { ACTIVITY } from '../data/activity';
import { delay } from '../lib/latency';

interface ListArgs {
  filters?: ActivityFilters;
  page?: number;
  pageSize?: number;
}

function applyFilters(filters: ActivityFilters | undefined): ActivityEntry[] {
  let pool = ACTIVITY.slice();
  if (!filters) return pool;
  if (filters.kind) pool = pool.filter((a) => a.kind === filters.kind);
  if (filters.actorId) pool = pool.filter((a) => a.actorId === filters.actorId);
  if (filters.query) {
    const q = filters.query.toLowerCase();
    pool = pool.filter(
      (a) =>
        a.actorLabel.toLowerCase().includes(q) ||
        a.message.toLowerCase().includes(q) ||
        (a.targetLabel?.toLowerCase().includes(q) ?? false),
    );
  }
  return pool;
}

export interface ActivityRepo {
  list(args?: ListArgs): Promise<Pagination<ActivityEntry>>;
}

export const activityRepo: ActivityRepo = {
  async list(args = {}) {
    const page = args.page ?? 1;
    const pageSize = args.pageSize ?? 20;
    const pool = applyFilters(args.filters);
    const start = (page - 1) * pageSize;
    return delay({
      items: pool.slice(start, start + pageSize).map((a) => ({ ...a })),
      total: pool.length,
      page,
      pageSize,
      hasMore: start + pageSize < pool.length,
    });
  },
};

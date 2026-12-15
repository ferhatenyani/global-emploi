import type { SourceHealth, SourceName } from '@jobmarket/types';
import { SOURCES } from '../data/sources';
import { delay } from '../lib/latency';

const sourceIndex: Map<SourceName, SourceHealth> = new Map(
  SOURCES.map((s) => [s.name, structuredClone(s)]),
);

export interface SourceRunHistoryEntry {
  id: string;
  startedAt: string;
  durationMs: number;
  status: 'ok' | 'skipped' | 'error';
  fetched: number;
  valid: number;
  inserted: number;
  updated: number;
  expired: number;
  message: string | null;
}

export interface IngestionDayPoint {
  date: string;
  value: number;
}

export interface SourceRepo {
  list(): Promise<SourceHealth[]>;
  byName(name: SourceName): Promise<SourceHealth | null>;
  setEnabled(name: SourceName, enabled: boolean): Promise<SourceHealth>;
  triggerRun(name: SourceName): Promise<SourceHealth>;
  runsFor?(name: SourceName, limit?: number): Promise<SourceRunHistoryEntry[]>;
  dailyIngestion?(days?: number): Promise<IngestionDayPoint[]>;
}

export const sourceRepo: SourceRepo = {
  async list() {
    return delay(Array.from(sourceIndex.values()).map((s) => structuredClone(s)));
  },
  async byName(name) {
    const s = sourceIndex.get(name);
    return delay(s ? structuredClone(s) : null);
  },
  async setEnabled(name, enabled) {
    const s = sourceIndex.get(name);
    if (!s) throw new Error(`source ${name} not found`);
    s.enabled = enabled;
    s.status = enabled ? 'healthy' : 'paused';
    return delay(structuredClone(s));
  },
  async triggerRun(name) {
    const s = sourceIndex.get(name);
    if (!s) throw new Error(`source ${name} not found`);
    s.lastRunAt = new Date().toISOString();
    s.lastSuccessAt = s.lastRunAt;
    s.status = 'healthy';
    s.lastErrorAt = null;
    s.lastErrorMessage = null;
    return delay(structuredClone(s));
  },
};

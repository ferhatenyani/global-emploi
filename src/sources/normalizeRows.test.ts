import { describe, expect, it, vi } from 'vitest';
import type { CanonicalJob } from '../types';
import type { Logger } from '../util/logger';
import { normalizeRows } from './normalizeRows';

function stubLogger(): Logger {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
}

const job = (id: string): CanonicalJob => ({ source_external_id: id } as unknown as CanonicalJob);

describe('normalizeRows', () => {
  it('drops the row that throws and keeps the rest, logging once', () => {
    const log = stubLogger();
    const raw = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const normalizeOne = (r: { id: string }): CanonicalJob => {
      if (r.id === 'b') throw new Error('boom');
      return job(r.id);
    };

    const jobs = normalizeRows(raw, normalizeOne, log, (r) => r.id);

    expect(jobs).toHaveLength(2);
    expect(jobs.map((j) => j.source_external_id)).toEqual(['a', 'c']);
    expect(log.warn).toHaveBeenCalledTimes(1);
  });
});

import { describe, it, expect, afterEach } from 'vitest';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describeOverrides, staleOverridesMs } from './staleWindows';
import { parseStaleDaysBySource } from '../config';
import { LocalJsonJobStore } from './LocalJsonJobStore';
import type { StoredJob } from '../types';

describe('parseStaleDaysBySource', () => {
  it('parses the shipped default', () => {
    expect(parseStaleDaysBySource('job_bank:30')).toEqual({ job_bank: 30 });
  });

  it('parses several entries and tolerates whitespace', () => {
    expect(parseStaleDaysBySource(' job_bank : 30 , ats:7 ')).toEqual({ job_bank: 30, ats: 7 });
  });

  it('treats an empty setting as "no overrides"', () => {
    expect(parseStaleDaysBySource('')).toEqual({});
    expect(parseStaleDaysBySource('  ,  ')).toEqual({});
  });

  it('throws on an unknown source name instead of silently ignoring it', () => {
    // Ignoring it would leave that source on the shared default window — the
    // exact failure the override exists to prevent, and an invisible one.
    expect(() => parseStaleDaysBySource('jobbank:30')).toThrow(/unknown source/);
  });

  it('throws on a window that is not a whole number of days >= 1', () => {
    expect(() => parseStaleDaysBySource('job_bank:0')).toThrow();
    expect(() => parseStaleDaysBySource('job_bank:-5')).toThrow();
    expect(() => parseStaleDaysBySource('job_bank:2.5')).toThrow();
    expect(() => parseStaleDaysBySource('job_bank:abc')).toThrow();
  });

  it('throws on a malformed entry', () => {
    expect(() => parseStaleDaysBySource('job_bank')).toThrow();
    expect(() => parseStaleDaysBySource('job_bank:30:extra')).toThrow();
  });
});

describe('staleOverridesMs / describeOverrides', () => {
  it('converts days to milliseconds', () => {
    expect(staleOverridesMs({ job_bank: 30 })).toEqual({ job_bank: 30 * 86_400_000 });
  });

  it('drops non-positive or non-finite windows defensively', () => {
    expect(staleOverridesMs({ job_bank: 0, ats: Number.NaN })).toEqual({});
  });

  it('renders overrides for a log line, and nothing when there are none', () => {
    expect(describeOverrides(staleOverridesMs({ job_bank: 30 }))).toBe(', except job_bank=30d');
    expect(describeOverrides({})).toBe('');
  });
});

describe('LocalJsonJobStore.expireStale — per-source windows', () => {
  let dir: string | null = null;

  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = null;
  });

  const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

  const job = (fingerprint: string, source: string, lastSeenDaysAgo: number): StoredJob =>
    ({
      fingerprint,
      source_name: source,
      source_external_id: fingerprint,
      title: 't',
      company: null,
      location: { city: null, region: null, country: 'CA', lat: null, lng: null },
      contract_type: null,
      is_remote: null,
      eligibility: {
        worldwide: false,
        regions: [],
        countries: [],
        timezones: null,
        visa: null,
        raw: null,
      },
      salary_min: null,
      salary_max: null,
      salary_currency: null,
      salary_period: null,
      category: null,
      language: null,
      posted_date: null,
      source_url: null,
      description: null,
      raw_json: null,
      first_seen_at: daysAgo(60),
      last_seen_at: daysAgo(lastSeenDaysAgo),
      status: 'active',
      expired_at: null,
    }) as unknown as StoredJob;

  async function seed(jobs: StoredJob[]) {
    dir = await mkdtemp(join(tmpdir(), 'jobmarket-stale-'));
    const path = join(dir, 'jobs.json');
    await writeFile(path, JSON.stringify(Object.fromEntries(jobs.map((j) => [j.fingerprint, j]))));
    return { store: new LocalJsonJobStore(path), path };
  }

  async function statuses(path: string): Promise<Record<string, string>> {
    const raw = JSON.parse(await readFile(path, 'utf8')) as Record<string, StoredJob>;
    return Object.fromEntries(Object.values(raw).map((j) => [j.fingerprint, j.status]));
  }

  it('judges a source by its own window while everything else keeps the default', async () => {
    const { store, path } = await seed([
      job('jb-fresh', 'job_bank', 10), // stale at the 3d default, fresh at 30d
      job('jb-old', 'job_bank', 40), // stale even at 30d
      job('other', 'jobicy', 10), // no override — the default applies
      job('other-fresh', 'jobicy', 1),
    ]);

    const { expired } = await store.expireStale(3 * 86_400_000, staleOverridesMs({ job_bank: 30 }));

    expect(expired).toBe(2);
    expect(await statuses(path)).toEqual({
      'jb-fresh': 'active',
      'jb-old': 'expired',
      other: 'expired',
      'other-fresh': 'active',
    });
  });

  it('sweeps in ONE pass — a long-window row is never expired by a default pass first', async () => {
    const { store, path } = await seed([job('jb', 'job_bank', 10)]);
    const { expired } = await store.expireStale(3 * 86_400_000, staleOverridesMs({ job_bank: 30 }));
    expect(expired).toBe(0);
    expect((await statuses(path))['jb']).toBe('active');
  });

  it('behaves exactly as before when no overrides are given', async () => {
    const { store, path } = await seed([job('jb', 'job_bank', 10), job('other', 'jobicy', 1)]);
    const { expired } = await store.expireStale(3 * 86_400_000);
    expect(expired).toBe(1);
    expect((await statuses(path))['jb']).toBe('expired');
  });
});

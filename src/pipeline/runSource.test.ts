/**
 * runSource — ingest freshness gate.
 *
 * A job's posted_date is the employer's posting date; first_seen_at is when WE
 * ingested it. A source that lists years-old reqs (ATS evergreen postings) must
 * NOT enter inventory as 'active' — upsert_jobs resets status to 'active' on
 * conflict, so expiring such a row after the fact is undone on the next fetch.
 * The gate therefore drops aged postings BEFORE upsert; a null/unparseable
 * posted_date is kept (no date to judge by — the staleness sweep is that net).
 *
 * config and the logger are mocked, so the test is hermetic.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { UNKNOWN_ELIGIBILITY } from '../eligibility';
import type { CanonicalJob } from '../types';
import type { SourceFetcher } from '../sources/types';
import type { JobStore } from '../store';

vi.mock('../config', () => ({
  config: { pipeline: { sourceTimeoutMs: 600_000, maxJobAgeDays: 60 } },
}));
vi.mock('../util/logger', () => ({
  createLogger: () => ({ info() {}, warn() {}, error() {}, debug() {} }),
}));

import { runSource } from './runSource';

const DAY = 86_400_000;

/** A schema-valid CanonicalJob; `postedDaysAgo === null` => null posted_date. */
function job(id: string, postedDaysAgo: number | null): CanonicalJob {
  return {
    title: `Job ${id}`,
    company: 'Acme',
    location: { city: null, region: null, country: null, lat: null, lng: null },
    contract_type: null,
    is_remote: 'remote',
    eligibility: UNKNOWN_ELIGIBILITY,
    salary_min: null,
    salary_max: null,
    salary_currency: null,
    salary_period: null,
    category: null,
    language: null,
    posted_date: postedDaysAgo === null ? null : new Date(Date.now() - postedDaysAgo * DAY).toISOString(),
    source_name: 'remotive',
    source_external_id: id,
    source_url: null,
    description: null,
    raw_json: {},
    fingerprint: `fp-${id}`,
  };
}

function fakeSource(jobs: CanonicalJob[], fetchesCompleteSet = true): SourceFetcher {
  return {
    name: 'remotive',
    fetchesCompleteSet,
    checkConfig: () => ({ ok: true, missing: [] }),
    run: async () => ({ jobs, seenExternalIds: jobs.map((j) => j.source_external_id) }),
  };
}

/** Capture exactly what reaches upsertMany. */
function fakeStore(captured: CanonicalJob[][]): JobStore {
  return {
    async upsertMany(jobs: CanonicalJob[]) {
      captured.push(jobs);
      return { inserted: jobs.length, updated: 0 };
    },
    async markMissingAndExpire() {
      return { expired: 0 };
    },
  } as unknown as JobStore;
}

let captured: CanonicalJob[][];
beforeEach(() => {
  captured = [];
});

describe('runSource — freshness gate', () => {
  it('drops postings older than maxJobAgeDays but keeps fresh and null-dated ones', async () => {
    const jobs = [
      job('fresh', 10), // 10d old  -> kept
      job('stale', 400), // >60d old -> dropped
      job('nulldate', null), // no date  -> kept (fallback)
    ];
    const summary = await runSource(fakeSource(jobs), fakeStore(captured));

    // All three pass the schema; only two survive the freshness gate.
    expect(summary.valid).toBe(3);
    expect(captured).toHaveLength(1);
    const upserted = captured[0]!.map((j) => j.source_external_id).sort();
    expect(upserted).toEqual(['fresh', 'nulldate']);
    expect(summary.inserted).toBe(2);
  });

  it('skips the upsert entirely when every posting is stale', async () => {
    const summary = await runSource(fakeSource([job('a', 500), job('b', 9000)]), fakeStore(captured));

    expect(summary.valid).toBe(2);
    expect(captured).toHaveLength(0); // nothing fresh to write
    expect(summary.inserted).toBe(0);
  });

  it('keeps a posting exactly at the horizon boundary (fresh side)', async () => {
    // 59 days < 60-day floor => still fresh.
    const summary = await runSource(fakeSource([job('edge', 59)]), fakeStore(captured));

    expect(captured).toHaveLength(1);
    expect(captured[0]!.map((j) => j.source_external_id)).toEqual(['edge']);
    expect(summary.inserted).toBe(1);
  });
});

describe('runSource — per-run expiry scope', () => {
  it('calls markMissingAndExpire for a complete-set source', async () => {
    const expire = vi.fn(async () => ({ expired: 2 }));
    const store = {
      async upsertMany(jobs: CanonicalJob[]) {
        return { inserted: jobs.length, updated: 0 };
      },
      markMissingAndExpire: expire,
    } as unknown as JobStore;

    const summary = await runSource(fakeSource([job('a', 5)], true), store);

    expect(expire).toHaveBeenCalledOnce();
    expect(summary.expired).toBe(2);
  });

  it('expires off the upserted rows, not the fetcher pre-validation seen-list', async () => {
    // A freshness-dropped row is still in the fetcher's seenExternalIds (built
    // from ALL normalized jobs), but must NOT keep its stale active row alive:
    // markMissingAndExpire should see only the ids we actually refreshed (upserted).
    const expire = vi.fn(async () => ({ expired: 1 }));
    const store = {
      async upsertMany(jobs: CanonicalJob[]) {
        return { inserted: jobs.length, updated: 0 };
      },
      markMissingAndExpire: expire,
    } as unknown as JobStore;

    const jobs = [job('fresh1', 5), job('dropped', 500), job('fresh2', 12)];
    await runSource(fakeSource(jobs, true), store);

    expect(expire).toHaveBeenCalledOnce();
    const [, seen] = expire.mock.calls[0]!;
    expect([...(seen as string[])].sort()).toEqual(['fresh1', 'fresh2']);
    expect(seen).not.toContain('dropped');
  });

  it('SKIPS markMissingAndExpire for a windowed source (fetchesCompleteSet=false)', async () => {
    // A capped/windowed source (e.g. RemoteOK) only sees a freshest window, so
    // expiring everything outside it would flap live jobs — expiry defers to the sweep.
    const expire = vi.fn(async () => ({ expired: 0 }));
    const store = {
      async upsertMany(jobs: CanonicalJob[]) {
        return { inserted: jobs.length, updated: 0 };
      },
      markMissingAndExpire: expire,
    } as unknown as JobStore;

    const summary = await runSource(fakeSource([job('a', 5)], false), store);

    expect(expire).not.toHaveBeenCalled();
    expect(summary.expired).toBe(0);
  });
});

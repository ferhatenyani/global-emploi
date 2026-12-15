import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { CanonicalJob, StoredJob, SourceName } from '../types';
import type { ExpireResult, IngestionRunRecord, JobStore, StoreSummary, UpsertResult } from './JobStore';
import { createLogger } from '../util/logger';
import { describeOverrides, type StaleWindowsMs } from './staleWindows';

const log = createLogger('store:local');

/**
 * Default JobStore: persists everything to a single JSON file on disk, keyed by
 * fingerprint. It exists so the whole pipeline runs and is verifiable today with
 * zero database. It intentionally mirrors the exact semantics a SupabaseJobStore
 * must implement (preserve first_seen_at, bump last_seen_at, expire-on-missing),
 * so swapping is purely a transport change — see JobStore.ts.
 *
 * Concurrency note: writes are atomic (temp file + rename) but this is a
 * single-process local tool, not a concurrent DB. That's fine for this phase.
 */
export class LocalJsonJobStore implements JobStore {
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private async readAll(): Promise<Record<string, StoredJob>> {
    try {
      const buf = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(buf) as Record<string, StoredJob>;
      return parsed ?? {};
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return {};
      throw err;
    }
  }

  private async writeAll(data: Record<string, StoredJob>): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await rename(tmp, this.filePath); // atomic replace
  }

  async upsertMany(jobs: CanonicalJob[]): Promise<UpsertResult> {
    if (jobs.length === 0) return { inserted: 0, updated: 0 };
    const data = await this.readAll();
    const now = new Date().toISOString();
    let inserted = 0;
    let updated = 0;

    for (const job of jobs) {
      const existing = data[job.fingerprint];
      if (existing) {
        data[job.fingerprint] = {
          ...job,
          first_seen_at: existing.first_seen_at, // immutable once set
          last_seen_at: now,
          status: 'active', // re-seeing a job revives it
          expired_at: null,
        };
        updated++;
      } else {
        data[job.fingerprint] = {
          ...job,
          first_seen_at: now,
          last_seen_at: now,
          status: 'active',
          expired_at: null,
        };
        inserted++;
      }
    }

    await this.writeAll(data);
    log.info(`upsertMany: +${inserted} new, ~${updated} updated (total ${Object.keys(data).length})`);
    return { inserted, updated };
  }

  async markMissingAndExpire(sourceName: string, seenExternalIds: string[]): Promise<ExpireResult> {
    const data = await this.readAll();
    const seen = new Set(seenExternalIds);
    const now = new Date().toISOString();
    let expired = 0;

    for (const job of Object.values(data)) {
      if (
        job.source_name === sourceName &&
        job.status === 'active' &&
        !seen.has(job.source_external_id)
      ) {
        job.status = 'expired';
        job.expired_at = now;
        expired++;
      }
    }

    if (expired > 0) await this.writeAll(data);
    log.info(`markMissingAndExpire(${sourceName}): ${expired} expired (saw ${seen.size} ids)`);
    return { expired };
  }

  async expireStale(
    maxAgeMs: number,
    overridesMsBySource: StaleWindowsMs = {},
  ): Promise<ExpireResult> {
    const data = await this.readAll();
    const now = Date.now();
    const nowIso = new Date(now).toISOString();
    let expired = 0;

    for (const job of Object.values(data)) {
      if (job.status !== 'active') continue;
      // Per-source window (§4f) falls back to the shared one. Resolved per row,
      // in a single pass, so a long-window source is never expired by the
      // default pass before its own would have run.
      const windowMs = overridesMsBySource[job.source_name as SourceName] ?? maxAgeMs;
      const cutoff = now - windowMs;
      const lastSeen = Date.parse(job.last_seen_at);
      // Guard against an unparseable timestamp — never expire on bad data.
      if (Number.isFinite(lastSeen) && lastSeen < cutoff) {
        job.status = 'expired';
        job.expired_at = nowIso;
        expired++;
      }
    }

    if (expired > 0) await this.writeAll(data);
    log.info(
      `expireStale: ${expired} expired (older than ${Math.round(maxAgeMs / 86_400_000)}d` +
        `${describeOverrides(overridesMsBySource)})`,
    );
    return { expired };
  }

  /**
   * Run-history for the no-database path: append one JSON line per source to
   * `ingestion-runs.jsonl` beside the job store, so local dev gets the same
   * queryable substrate (`jq` over the file) the Supabase store gets via the
   * record_ingestion_runs RPC. Append-only JSONL — fine for a single-process
   * local tool (same concurrency caveat as the main store above).
   */
  async recordRuns(runId: string, runs: IngestionRunRecord[]): Promise<void> {
    if (runs.length === 0) return;
    const path = join(dirname(this.filePath), 'ingestion-runs.jsonl');
    const createdAt = new Date().toISOString();
    const lines = runs.map((r) => JSON.stringify({ run_id: runId, created_at: createdAt, ...r })).join('\n');
    await mkdir(dirname(path), { recursive: true });
    await appendFile(path, `${lines}\n`, 'utf8');
    log.info(`recordRuns: appended ${runs.length} run row(s) to ${path} (run_id=${runId})`);
  }

  /**
   * Per-source footprint tallied from the in-memory JSON — the local mirror of
   * the store_summary() RPC (migration 0016). last_seen_at is the max ISO string
   * per source (lexical max works on uniform ISO-8601 timestamps). A missing
   * store file reads as {} (see readAll), so this returns an empty list.
   */
  async summarize(): Promise<StoreSummary[]> {
    const data = await this.readAll();
    const bySource = new Map<string, StoreSummary>();
    for (const job of Object.values(data)) {
      let s = bySource.get(job.source_name);
      if (!s) {
        s = { source_name: job.source_name, total: 0, active: 0, expired: 0, last_seen_at: null };
        bySource.set(job.source_name, s);
      }
      s.total++;
      if (job.status === 'active') s.active++;
      else s.expired++;
      if (s.last_seen_at === null || job.last_seen_at > s.last_seen_at) {
        s.last_seen_at = job.last_seen_at;
      }
    }
    return [...bySource.values()].sort((a, b) => a.source_name.localeCompare(b.source_name));
  }
}

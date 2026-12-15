/**
 * Print a quick per-source summary of what's currently in the store — the
 * pipeline's at-a-glance health check.
 *   npm run inspect:store
 *
 * Backend-agnostic: it builds the store via the factory and calls
 * store.summarize(), so it reports against EITHER backend with no special-casing.
 *   - local:    tallied from the JSON file (LocalJsonJobStore.summarize)
 *   - supabase: the store_summary() read RPC (migration 0016) — a live-DB health
 *               check, run with the service-role key (server-side only).
 */
import { config } from '../config';
import { createJobStore } from '../store';
import { createLogger } from '../util/logger';

const log = createLogger('inspect:store');

/** Compact "how long ago" for a last_seen_at, e.g. "3h ago" / "2d ago". */
function recency(iso: string | null): string {
  if (!iso) return 'never';
  const seen = Date.parse(iso);
  if (!Number.isFinite(seen)) return iso; // surface a bad timestamp rather than hide it
  const ms = Date.now() - seen;
  if (ms < 0) return 'just now';
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

async function main() {
  const store = createJobStore();
  const summaries = await store.summarize();
  await store.close?.();

  // Where the numbers came from — file path for local, the live URL host for
  // supabase (never the service-role key).
  const origin =
    config.store.kind === 'supabase'
      ? `supabase (${config.store.supabaseUrl ?? '?'})`
      : `local (${config.store.localPath})`;

  if (summaries.length === 0) {
    console.log(`Store: ${origin}`);
    console.log('No jobs yet. Run a fetcher first.');
    return;
  }

  const total = summaries.reduce((sum, s) => sum + s.total, 0);
  const active = summaries.reduce((sum, s) => sum + s.active, 0);

  console.log(`Store: ${origin}`);
  console.log(`Total jobs: ${total} (${active} active)\n`);
  for (const s of summaries) {
    console.log(
      `  ${s.source_name.padEnd(16)} total=${String(s.total).padStart(6)}` +
        ` active=${String(s.active).padStart(6)} expired=${String(s.expired).padStart(6)}` +
        `  last seen ${recency(s.last_seen_at)}`,
    );
  }
}

main().catch((err) => {
  log.error('inspect failed', err);
  process.exit(1);
});

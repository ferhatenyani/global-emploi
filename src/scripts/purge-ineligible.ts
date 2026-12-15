/**
 * One-shot cleanup of confirmed-ineligible rows from the Supabase SERVING set.
 *
 * This is the active counterpart to the passive drain (turn the ingest gate on
 * and the staleness sweep ages locked rows out in ~EXPIRY_STALE_DAYS). It deletes
 * rows whose stored `audience_verdict = 'ineligible'` via the service-role RPC
 * prune_ineligible_jobs (migration 0009). It does NOT touch the local archive.
 *
 * DRY-RUN BY DEFAULT — prints how many rows WOULD be deleted and changes nothing.
 * Pass --apply (or PURGE_APPLY=1) to actually delete. Idempotent: re-running after
 * an apply just reports/deletes whatever is ineligible now.
 *
 *   npm run purge:ineligible              # dry run: count only
 *   npm run purge:ineligible -- --apply   # actually delete
 *
 * NOTE: the verdict is for the CONFIGURED audience (AUDIENCE_*). If you changed
 * the audience, run recompute_audience_verdict first so 'ineligible' is current.
 */
import { config } from '../config';
import { createLogger } from '../util/logger';
import { createRpcClient } from '../util/supabaseRpc';

const log = createLogger('purge:ineligible');

async function main() {
  const apply =
    process.argv.includes('--apply') ||
    ['1', 'true', 'yes', 'on'].includes((process.env.PURGE_APPLY ?? '').toLowerCase());

  // Service-role only — this is a destructive maintenance op against live data.
  if (config.store.kind !== 'supabase') {
    throw new Error(
      `purge:ineligible targets Supabase, but JOB_STORE=${config.store.kind}. Set JOB_STORE=supabase.`,
    );
  }
  if (!config.store.supabaseUrl || !config.store.supabaseServiceRoleKey) {
    throw new Error('purge:ineligible requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (server-side).');
  }

  const client = createRpcClient({
    url: config.store.supabaseUrl,
    serviceRoleKey: config.store.supabaseServiceRoleKey,
    logger: log,
  });

  const count = await client.rpc<number>('prune_ineligible_jobs', { p_apply: apply });

  if (apply) {
    log.info(`done: deleted ${count} ineligible row(s) for audience [${config.audience.countries.join(', ')}].`);
  } else {
    log.info(
      `dry run: ${count} ineligible row(s) WOULD be deleted for audience ` +
        `[${config.audience.countries.join(', ')}]. Re-run with --apply to delete.`,
    );
  }
}

main().catch((err) => {
  log.error('purge failed', err);
  process.exit(1);
});

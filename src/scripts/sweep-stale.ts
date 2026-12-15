/**
 * Standalone staleness sweep (ARCHITECTURE.md Decision 1C). Expires any active
 * job not re-seen within the grace window — independent of a fetch, so it can
 * run on its own nightly cron as the "source went quiet" safety net.
 *
 * fetch:all already runs this after every full pass; this script is for running
 * it on its own schedule (or manually).
 *
 *   npm run sweep:stale            # uses EXPIRY_STALE_DAYS (default 3)
 *   npm run sweep:stale -- 7       # override: expire jobs unseen for 7 days
 */
import { config } from '../config';
import { createJobStore } from '../store';
import { createLogger } from '../util/logger';
import { describeOverrides, staleOverridesMs } from '../store/staleWindows';

const log = createLogger('sweep:stale');

async function main() {
  const argDays = Number(process.argv[2]);
  const days = Number.isFinite(argDays) && argDays > 0 ? argDays : config.expiry.staleDays;

  // A CLI day count overrides the DEFAULT window only; per-source windows
  // (§4f) still apply, because the reason a source has its own window — its
  // fetch window is far narrower than its postings' lifetime — doesn't change
  // just because an operator asked for a one-off sweep. They're logged below so
  // the effective windows are never a surprise.
  const overrides = staleOverridesMs(config.expiry.staleDaysBySource);

  const store = createJobStore();
  const { expired } = await store.expireStale(days * 86_400_000, overrides);
  log.info(`done: ${expired} job(s) expired (unseen > ${days}d${describeOverrides(overrides)})`);
  await store.close?.();
}

main().catch((err) => {
  log.error('sweep failed', err);
  process.exit(1);
});

/**
 * Notification worker entry point (ARCHITECTURE.md §9). Finds jobs added since
 * the last run, matches them to user profiles, and emails one digest per user.
 *
 * Run it right AFTER fetch:all so "new jobs" means "jobs this fetch added":
 *   npm run notify:users
 *
 * Test it safely before a Resend key / real users exist:
 *   NOTIFY_DRY_RUN=1 npm run notify:users   # match + render, send/log nothing
 *
 * Exit codes (so a scheduler can alert): 0 = clean, 1 = the run errored or at
 * least one digest failed to send.
 */
import { bootstrapNet } from '../util/net';
import { runNotificationWorker } from '../notify/worker';
import { createLogger } from '../util/logger';

const log = createLogger('notify:users');

bootstrapNet();

async function main() {
  const s = await runNotificationWorker();

  if (s.dryRun) {
    log.info(`dry run: ${s.matched} match(es) for ${s.users} user(s) — nothing sent`);
    process.exit(0);
  }

  log.info(
    `done: ${s.sent}/${s.users} digest(s) sent, ${s.failed} failed, ` +
      `${s.logged} notification(s) logged (${s.matched} job match(es))`,
  );

  // Surface delivery failures as a non-zero exit so the scheduler notices, but
  // only after we've sent + logged everyone we could (the watermark already
  // advanced, so failures are not silently retried — see worker.ts).
  if (s.failed > 0) {
    log.error(`${s.failed} digest(s) failed to send — see errors above`);
    process.exit(1);
  }
  process.exit(0);
}

main().catch((err) => {
  log.error('notify worker failed', err);
  process.exit(1);
});

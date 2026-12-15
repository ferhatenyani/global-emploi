/**
 * Run ONLY the Remotive fetcher, persist to the store, and print a sample.
 *   npm run fetch:remotive
 * NOTE: Remotive data is ~24h delayed and its ToS limits polling to ~4×/day —
 * schedule this daily, not on every pipeline pass.
 */
import { bootstrapNet } from '../util/net';
import { createJobStore } from '../store';
import { remotiveSource } from '../sources/remotive';
import { runSource } from '../pipeline/runSource';
import { printSummary } from '../pipeline/report';

bootstrapNet();

async function main() {
  const store = createJobStore();
  const summary = await runSource(remotiveSource, store);
  printSummary(summary);
  await store.close?.();
  process.exit(summary.status === 'error' ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});

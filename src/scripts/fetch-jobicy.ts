/**
 * Run ONLY the Jobicy fetcher, persist to the store, and print a sample.
 *   npm run fetch:jobicy
 */
import { bootstrapNet } from '../util/net';
import { createJobStore } from '../store';
import { jobicySource } from '../sources/jobicy';
import { runSource } from '../pipeline/runSource';
import { printSummary } from '../pipeline/report';

bootstrapNet();

async function main() {
  const store = createJobStore();
  const summary = await runSource(jobicySource, store);
  printSummary(summary);
  await store.close?.();
  process.exit(summary.status === 'error' ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});

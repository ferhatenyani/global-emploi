/**
 * Run ONLY the Himalayas fetcher, persist to the store, and print a sample.
 *   npm run fetch:himalayas
 */
import { bootstrapNet } from '../util/net';
import { createJobStore } from '../store';
import { himalayasSource } from '../sources/himalayas';
import { runSource } from '../pipeline/runSource';
import { printSummary } from '../pipeline/report';

bootstrapNet();

async function main() {
  const store = createJobStore();
  const summary = await runSource(himalayasSource, store);
  printSummary(summary);
  await store.close?.();
  process.exit(summary.status === 'error' ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});

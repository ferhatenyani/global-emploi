/**
 * Run ONLY the Arbeitnow fetcher, persist to the store, and print a sample.
 *   npm run fetch:arbeitnow
 */
import { bootstrapNet } from '../util/net';
import { createJobStore } from '../store';
import { arbeitnowSource } from '../sources/arbeitnow';
import { runSource } from '../pipeline/runSource';
import { printSummary } from '../pipeline/report';

bootstrapNet();

async function main() {
  const store = createJobStore();
  const summary = await runSource(arbeitnowSource, store);
  printSummary(summary);
  await store.close?.();
  process.exit(summary.status === 'error' ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});

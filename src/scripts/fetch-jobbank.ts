/**
 * Run ONLY the Canada Job Bank fetcher, persist to the store, and print a sample.
 *   npm run fetch:jobbank
 * No credentials needed — reads the public foreign-candidate Atom feed
 * (fglo=1). See ARCHITECTURE.md 4f for what that view is and why it is the
 * only Job Bank route that can serve this audience.
 */
import { bootstrapNet } from '../util/net';
import { createJobStore } from '../store';
import { jobBankSource } from '../sources/jobbank';
import { runSource } from '../pipeline/runSource';
import { printSummary } from '../pipeline/report';

bootstrapNet();

async function main() {
  const store = createJobStore();
  const summary = await runSource(jobBankSource, store);
  printSummary(summary);
  await store.close?.();
  process.exit(summary.status === 'error' ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});

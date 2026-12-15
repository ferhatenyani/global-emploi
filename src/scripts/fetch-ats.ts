/**
 * Run ONLY the ATS fetcher (Greenhouse/Lever/Ashby per-company boards), persist
 * to the store, and print a sample. Edit src/sources/ats/companies.ts to control
 * which companies are pulled.
 *   npm run fetch:ats
 */
import { bootstrapNet } from '../util/net';
import { createJobStore } from '../store';
import { atsSource } from '../sources/ats';
import { runSource } from '../pipeline/runSource';
import { printSummary } from '../pipeline/report';

bootstrapNet();

async function main() {
  const store = createJobStore();
  const summary = await runSource(atsSource, store);
  printSummary(summary);
  await store.close?.();
  process.exit(summary.status === 'error' ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});

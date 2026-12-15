import type { CanonicalJob } from '../types';
import type { RunSummary } from './runSource';

/**
 * Pretty-print a run summary + a few normalized jobs so you can visually verify
 * real data. raw_json is omitted and description truncated to keep it readable;
 * the full records live in the store file.
 */
export function printSummary(summary: RunSummary): void {
  const line = '─'.repeat(70);
  console.log(`\n${line}`);
  console.log(`SOURCE: ${summary.source}   STATUS: ${summary.status.toUpperCase()}`);
  if (summary.message) console.log(`note: ${summary.message}`);
  console.log(
    `fetched=${summary.fetched}  valid=${summary.valid}  invalid=${summary.invalid}  ` +
      `inserted=${summary.inserted}  updated=${summary.updated}  expired=${summary.expired}`,
  );
  console.log(line);

  if (summary.sample.length > 0) {
    console.log(`\nSample of ${summary.sample.length} normalized job(s):\n`);
    for (const job of summary.sample) {
      console.log(JSON.stringify(forDisplay(job), null, 2));
      console.log('');
    }
  }
}

/** Compact a job for console display: drop raw_json, truncate description. */
function forDisplay(job: CanonicalJob): Record<string, unknown> {
  const { raw_json, description, ...rest } = job;
  return {
    ...rest,
    description:
      description && description.length > 240 ? `${description.slice(0, 240)}…` : description,
    raw_json: '[omitted — see store file]',
  };
}

export function printFinalTable(summaries: RunSummary[]): void {
  console.log('\n\n=== RUN COMPLETE ===');
  for (const s of summaries) {
    console.log(
      `  ${s.source.padEnd(16)} ${s.status.padEnd(8)} ` +
        `fetched=${s.fetched} valid=${s.valid} new=${s.inserted} updated=${s.updated} expired=${s.expired} ` +
        `${(s.duration_ms / 1000).toFixed(1)}s` +
        (s.message ? `  (${s.message})` : ''),
    );
  }
}

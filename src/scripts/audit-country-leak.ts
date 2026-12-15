/**
 * ONE-OFF AUDIT (2026-08-19) — "why does the serving set contain US jobs?"
 *
 * Runs every ACTIVE source in memory (no store reads/writes, like bakeoff), then
 * for each job asks two questions the pipeline never asks together:
 *
 *   1. What VERDICT does the canonical rule give it? (evaluateEligibility)
 *   2. What COUNTRY is derivable from the strings we already store?
 *      — resolveJobCountry(eligibility.raw)  ... the candidate-restriction label
 *      — resolveJobCountry(location.city)    ... the physical label (ats/arbeitnow)
 *
 * The point: for the 4 remote boards `location.country` is hardcoded null, so the
 * only country gate in the system (§4d) reads NULL and never fires — yet the
 * country is sitting right there in `eligibility.raw`, resolvable by the curated
 * gazetteer we already ship. This prints how many SERVED rows that affects.
 *
 * Kept (not deleted) because it is the only thing that answers "what is actually
 * in the served set, and why" without DB access — it re-derives the whole corpus
 * from the live sources in memory. Re-run it after any eligibility change, and
 * before/after the §4e rollout, to get the same numbers ARCHITECTURE.md §4e cites.
 *
 * Run: npm run audit:country-leak
 */
import { writeFileSync } from 'node:fs';
import { getActiveSources } from '../sources';
import { config } from '../config';
import { evaluateEligibility } from '../eligibility';
import { resolveJobCountry } from '../location';
import type { CanonicalJob, SourceName } from '../types';

type Row = {
  source: SourceName;
  verdict: 'eligible' | 'ineligible' | 'unknown';
  /** Country derivable from the candidate-restriction label. */
  rawCountry: string | null;
  /** Country derivable from the physical label. */
  locCountry: string | null;
  /** Country stored today (drives the §4d gate). */
  storedCountry: string | null;
  worldwide: boolean;
  hasGeoLock: boolean;
  visa: string | null;
  isRemote: string | null;
  rawLabel: string | null;
  city: string | null;
  title: string;
  company: string | null;
};

function pct(n: number, total: number): string {
  return total === 0 ? '  0.0%' : `${((100 * n) / total).toFixed(1).padStart(5)}%`;
}

function tally<T extends string | null>(rows: Row[], key: (r: Row) => T): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = String(key(r) ?? '∅');
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

async function main() {
  const rows: Row[] = [];
  for (const source of getActiveSources()) {
    const cfg = source.checkConfig();
    if (!cfg.ok) {
      console.log(`[skip] ${source.name}: ${cfg.missing.join(', ')}`);
      continue;
    }
    process.stdout.write(`[run ] ${source.name} ... `);
    let jobs: CanonicalJob[] = [];
    try {
      jobs = (await source.run()).jobs;
    } catch (err) {
      console.log(`ERROR ${(err as Error).message}`);
      continue;
    }
    console.log(`${jobs.length} jobs`);
    for (const j of jobs) {
      rows.push({
        source: source.name,
        verdict: evaluateEligibility(config.audience, j),
        rawCountry: resolveJobCountry(j.eligibility.raw),
        locCountry: resolveJobCountry(j.location.city),
        storedCountry: j.location.country,
        worldwide: j.eligibility.worldwide,
        hasGeoLock: j.eligibility.regions.length > 0 || j.eligibility.countries.length > 0,
        visa: j.eligibility.visa,
        isRemote: j.is_remote,
        rawLabel: j.eligibility.raw,
        city: j.location.city,
        title: j.title,
        company: j.company,
      });
    }
  }

  const total = rows.length;
  const served = rows.filter((r) => r.verdict !== 'ineligible'); // what RLS actually shows
  console.log(`\n${'='.repeat(78)}\nCORPUS: ${total} jobs, ${served.length} SERVED (verdict <> 'ineligible')\n${'='.repeat(78)}`);

  writeFileSync('./data/audit-rows.json', JSON.stringify(rows));
  console.log('\n-- verdict split (whole corpus) --');
  for (const [k, n] of tally(rows, (r) => r.verdict)) console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}  ${pct(n, total)}`);

  console.log('\n-- SERVED rows: country derivable from the strings we already store --');
  const derived = (r: Row) => r.storedCountry ?? r.rawCountry ?? r.locCountry;
  for (const [k, n] of tally(served, derived).slice(0, 20)) {
    console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}  ${pct(n, served.length)}`);
  }

  const usServed = served.filter((r) => derived(r) === 'US');
  console.log(`\n${'='.repeat(78)}\nUS JOBS IN THE SERVED SET: ${usServed.length}  (${pct(usServed.length, served.length)} of served)\n${'='.repeat(78)}`);
  console.log('\n-- by source --');
  for (const [k, n] of tally(usServed, (r) => r.source)) console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}`);
  console.log('\n-- by verdict --');
  for (const [k, n] of tally(usServed, (r) => r.verdict)) console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}`);
  console.log('\n-- by (verdict, why it passed) --');
  for (const [k, n] of tally(usServed, (r) =>
    r.verdict === 'eligible'
      ? r.worldwide ? 'eligible: worldwide=true' : r.hasGeoLock ? 'eligible: geo overlap' : 'eligible: tz fallback'
      : 'unknown: no usable signal',
  )) console.log(`  ${k.padEnd(30)} ${String(n).padStart(6)}`);
  console.log('\n>> ARE THE LEAKED US ROWS REMOTE? --');
  console.log('   is_remote:');
  for (const [k, n] of tally(usServed, (r) => r.isRemote)) console.log(`     ${k.padEnd(10)} ${String(n).padStart(6)}  ${pct(n, usServed.length)}`);
  console.log('   is_remote x how the country was named:');
  for (const [k, n] of tally(usServed, (r) =>
    `${r.isRemote ?? 'null'} / ${r.city === null ? 'label read as REMOTE and still named US' : 'label is a PLACE: ' + (r.city ?? '')}`,
  ).slice(0, 12)) console.log(`     ${String(n).padStart(5)}  ${k.slice(0, 62)}`);
  console.log('   remote US rows — is any of them claimed open beyond the US?');
  const remoteUs = usServed.filter((r) => r.isRemote === 'remote');
  for (const [k, n] of tally(remoteUs, (r) =>
    r.worldwide ? 'worldwide=true' : r.hasGeoLock ? 'has region/country lock' : 'NO openness claim at all',
  )) console.log(`     ${k.padEnd(28)} ${String(n).padStart(6)}`);
  console.log('   sample of remote US rows, with the physical label:');
  for (const r of remoteUs.slice(0, 14)) {
    console.log(`     [${r.source}] ${(r.company ?? '—').slice(0, 16).padEnd(16)} city=${JSON.stringify(r.city ?? null)?.slice(0, 26).padEnd(26)} raw=${JSON.stringify(r.rawLabel ?? null)?.slice(0, 24).padEnd(24)} | ${r.title.slice(0, 34)}`);
  }

  console.log('\n-- storedCountry on those US rows (what the §4d gate actually reads) --');
  for (const [k, n] of tally(usServed, (r) => r.storedCountry)) console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}`);

  console.log('\n-- sample of 25 leaked US rows --');
  for (const r of usServed.slice(0, 25)) {
    console.log(
      `  [${r.source}/${r.verdict}] ${(r.company ?? '—').slice(0, 22).padEnd(22)} | raw=${JSON.stringify(r.rawLabel)?.slice(0, 34).padEnd(34)} | ww=${r.worldwide ? 'Y' : 'n'} rem=${r.isRemote ?? '∅'} | ${r.title.slice(0, 40)}`,
    );
  }

  console.log('\n-- the "no signal ⇒ worldwide" assumption (build.ts) on SERVED rows --');
  const noSignalWorldwide = served.filter((r) => r.worldwide && !r.rawLabel);
  console.log(`  rows with worldwide=true asserted from an ABSENT label: ${noSignalWorldwide.length} (${pct(noSignalWorldwide.length, served.length)} of served)`);
  for (const [k, n] of tally(noSignalWorldwide, (r) => r.source)) console.log(`    ${k.padEnd(12)} ${String(n).padStart(6)}`);

  console.log('\n-- SERVED "unknown" rows (kept by design; RLS shows them) --');
  const unk = served.filter((r) => r.verdict === 'unknown');
  console.log(`  total unknown served: ${unk.length} (${pct(unk.length, served.length)} of served)`);
  for (const [k, n] of tally(unk, (r) => r.source)) console.log(`    ${k.padEnd(12)} ${String(n).padStart(6)}`);
  console.log('  top raw labels among unknown:');
  for (const [k, n] of tally(unk, (r) => r.rawLabel).slice(0, 15)) console.log(`    ${String(n).padStart(5)}  ${k.slice(0, 60)}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

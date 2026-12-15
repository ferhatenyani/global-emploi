/**
 * Local bake-off (task B). Runs each ACTIVE source's run() purely in memory —
 * no store reads or writes, so your existing jobs.json is never touched — and
 * reports the numbers we need to validate the 4-source choice:
 *
 *   - volume per source + total
 *   - % remote (the boards are remote-only, so this is a sanity check)
 *   - cross-source overlap: how many jobs appear on more than one board
 *
 * Overlap can't use `fingerprint` (that's per-source by design). We build a
 * content key from company + a normalized title instead. It's heuristic — good
 * enough to answer "are these four boards mostly the same jobs or mostly
 * additive?", not a production dedup.
 *
 * Run: npx tsx src/scripts/bakeoff.ts
 */
import { getActiveSources, getSource } from '../sources';
import { SOURCE_NAMES } from '../types';
import type { CanonicalJob, SourceName } from '../types';
import { config } from '../config';
import { evaluateEligibility } from '../eligibility';
import { createLogger } from '../util/logger';

const log = createLogger('bakeoff');

/** Heuristic content key for cross-source overlap: company|normalized-title. */
function contentKey(job: CanonicalJob): string | null {
  const company = (job.company ?? '').toLowerCase().trim();
  const title = (job.title ?? '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ') // drop parenthetical "(Remote)", "(Paris, France)"
    .replace(/[^a-z0-9]+/g, ' ') // collapse punctuation
    .replace(/\b(remote|hybrid|m\/f\/d|h\/f|f\/m|all genders)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!company || !title) return null; // can't reliably match without both
  return `${company}|${title}`;
}

function pct(n: number, total: number): string {
  return total === 0 ? '0%' : `${((100 * n) / total).toFixed(1)}%`;
}

async function main() {
  // Default to the active set; or pass explicit source names as argv to probe
  // dormant ones, e.g. `npx tsx src/scripts/bakeoff.ts arbeitnow ats`.
  const argNames = process.argv.slice(2).filter((a) => SOURCE_NAMES.includes(a as SourceName));
  const sources =
    argNames.length > 0 ? argNames.map((n) => getSource(n as SourceName)) : getActiveSources();
  const perSource: { name: SourceName; jobs: CanonicalJob[]; ms: number }[] = [];

  for (const source of sources) {
    const cfg = source.checkConfig();
    if (!cfg.ok) {
      log.warn(`${source.name}: skipped — missing config: ${cfg.missing.join(', ')}`);
      continue;
    }
    log.info(`running ${source.name} ...`);
    const t0 = Date.now();
    try {
      const { jobs } = await source.run();
      perSource.push({ name: source.name, jobs, ms: Date.now() - t0 });
      log.info(`${source.name}: ${jobs.length} jobs in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    } catch (err) {
      log.error(`${source.name}: FAILED — ${(err as Error).message}`);
      perSource.push({ name: source.name, jobs: [], ms: Date.now() - t0 });
    }
  }

  const allJobs = perSource.flatMap((s) => s.jobs);
  const total = allJobs.length;

  // ---- Per-source table ------------------------------------------------------
  console.log('\n========== VOLUME ==========');
  console.log('source        jobs   remote   no-loc   time');
  for (const s of perSource) {
    const remote = s.jobs.filter((j) => j.is_remote === 'remote').length;
    const noLoc = s.jobs.filter((j) => !j.location.country && !j.location.city).length;
    console.log(
      `${s.name.padEnd(12)} ${String(s.jobs.length).padStart(5)}  ` +
        `${pct(remote, s.jobs.length).padStart(6)}  ${pct(noLoc, s.jobs.length).padStart(6)}  ` +
        `${(s.ms / 1000).toFixed(1)}s`,
    );
  }
  const remoteAll = allJobs.filter((j) => j.is_remote === 'remote').length;
  console.log(`${'TOTAL'.padEnd(12)} ${String(total).padStart(5)}  ${pct(remoteAll, total).padStart(6)}`);

  // ---- is_remote distribution (these are remote-only boards) -----------------
  console.log('\n========== is_remote field ==========');
  const remoteBuckets = new Map<string, number>();
  for (const j of allJobs) remoteBuckets.set(String(j.is_remote), (remoteBuckets.get(String(j.is_remote)) ?? 0) + 1);
  for (const [k, v] of [...remoteBuckets.entries()].sort((a, b) => b[1] - a[1])) {
    console.log(`  ${k.padEnd(8)} ${String(v).padStart(5)}  ${pct(v, total)}`);
  }

  // ---- ELIGIBLE-for-audience yield (the visa-sourcing scoreboard) ------------
  // The number that matters this session: net-new inventory a North African may
  // actually take — worldwide-remote OR visa-sponsored-abroad — using the
  // CANONICAL predicate (evaluateEligibility) + the configured audience. We split
  // "eligible" into its two routes so a source's contribution is legible.
  const audience = config.audience;
  console.log('\n========== ELIGIBLE YIELD ==========');
  console.log(`audience: countries=[${audience.countries.join(',')}] regions=[${audience.regions.join(',')}]`);
  console.log('source        jobs  eligible  =remote  =visa   unknown  ineligible');
  let elTotal = 0;
  let elRemoteTotal = 0;
  let elVisaTotal = 0;
  for (const s of perSource) {
    let eligible = 0;
    let elRemote = 0;
    let elVisa = 0;
    let unknown = 0;
    let ineligible = 0;
    for (const j of s.jobs) {
      const verdict = evaluateEligibility(audience, j);
      if (verdict === 'eligible') {
        eligible++;
        if (j.eligibility.visa === 'sponsored') elVisa++;
        else elRemote++;
      } else if (verdict === 'unknown') unknown++;
      else ineligible++;
    }
    elTotal += eligible;
    elRemoteTotal += elRemote;
    elVisaTotal += elVisa;
    console.log(
      `${s.name.padEnd(12)} ${String(s.jobs.length).padStart(5)}  ` +
        `${String(eligible).padStart(7)}  ${String(elRemote).padStart(6)}  ${String(elVisa).padStart(5)}  ` +
        `${String(unknown).padStart(7)}  ${String(ineligible).padStart(9)}`,
    );
  }
  console.log(
    `${'TOTAL'.padEnd(12)} ${String(total).padStart(5)}  ` +
      `${String(elTotal).padStart(7)}  ${String(elRemoteTotal).padStart(6)}  ${String(elVisaTotal).padStart(5)}  ` +
      `(${pct(elTotal, total)} eligible)`,
  );

  // ---- Cross-source overlap --------------------------------------------------
  // Map contentKey -> set of source names it appears in.
  const keyToSources = new Map<string, Set<SourceName>>();
  let unkeyable = 0;
  for (const s of perSource) {
    for (const j of s.jobs) {
      const k = contentKey(j);
      if (!k) {
        unkeyable++;
        continue;
      }
      if (!keyToSources.has(k)) keyToSources.set(k, new Set());
      keyToSources.get(k)!.add(s.name);
    }
  }
  const uniqueKeys = keyToSources.size;
  const multiSource = [...keyToSources.values()].filter((set) => set.size > 1).length;

  console.log('\n========== OVERLAP (heuristic company|title key) ==========');
  console.log(`  keyable jobs:        ${total - unkeyable} (dropped ${unkeyable} missing company/title)`);
  console.log(`  distinct jobs:       ${uniqueKeys}`);
  console.log(`  on >1 source:        ${multiSource}  (${pct(multiSource, uniqueKeys)} of distinct)`);
  console.log(`  duplication rate:    ${pct(total - unkeyable - uniqueKeys, total - unkeyable)} of keyable rows are dupes`);

  // Pairwise overlap matrix.
  const names = perSource.map((s) => s.name);
  console.log('\n  pairwise shared jobs:');
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i]!;
      const b = names[j]!;
      let shared = 0;
      for (const set of keyToSources.values()) {
        if (set.has(a) && set.has(b)) shared++;
      }
      if (shared > 0) console.log(`    ${a} ∩ ${b}: ${shared}`);
    }
  }

  console.log('\n========== BOTTOM LINE ==========');
  console.log(`  ${total} jobs fetched across ${perSource.length} sources`);
  console.log(`  ${uniqueKeys} distinct (after heuristic dedup) — ${pct(uniqueKeys, total - unkeyable)} unique`);
  console.log(`  ${pct(remoteAll, total)} flagged is_remote=remote\n`);
}

main().catch((err) => {
  log.error('bakeoff failed', err);
  process.exit(1);
});

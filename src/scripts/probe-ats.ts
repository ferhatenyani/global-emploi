/**
 * Re-probe the curated ATS company slugs WITHOUT writing to any store. ATS
 * eligibility is a per-employer curated assertion (visaSponsor in companies.ts),
 * so a slug that was renamed/removed (404) or a company that quietly stopped
 * posting (0 rows) silently erodes the source's accuracy. This hits each board
 * once, prints a per-company count, and exits non-zero if any company is
 * UNREACHABLE (fetch error) or EMPTY (0 postings) — so a scheduled run (see
 * .github/workflows/probe-ats.yml) goes red and prompts a companies.ts prune.
 *   npm run probe:ats
 */
import { bootstrapNet } from '../util/net';
import { probeAllCompanies } from '../sources/ats/client';

bootstrapNet();

async function main() {
  const results = await probeAllCompanies();

  let unreachable = 0;
  let empty = 0;
  for (const r of results) {
    const who = `${r.company.provider}/${r.company.slug}`;
    if (r.error) {
      unreachable++;
      console.log(`  ❌ ${who.padEnd(28)} UNREACHABLE — ${r.error}`);
    } else if (r.count === 0) {
      empty++;
      console.log(`  ⚠️  ${who.padEnd(28)} 0 postings (reachable but empty)`);
    } else {
      console.log(`  ✅ ${who.padEnd(28)} ${r.count} postings`);
    }
  }

  const ok = results.length - unreachable - empty;
  console.log(
    `\nProbed ${results.length} companies: ${ok} ok, ${empty} empty, ${unreachable} unreachable.`,
  );

  if (unreachable > 0 || empty > 0) {
    console.log('One or more curated slugs need attention in src/sources/ats/companies.ts.');
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});

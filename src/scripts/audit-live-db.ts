/**
 * READ-ONLY live audit of the Supabase serving set (§4e rollout support).
 *
 * Calls two SECURITY DEFINER, service_role-only RPCs and NOTHING else:
 *   store_summary()      (0016) — rows per source by lifecycle
 *   eligibility_census() (0040) — verdict x country x source, plus what each row
 *                                 WOULD become with the §4e gate off vs on
 * It never writes, never calls a mutating RPC, and never touches a row.
 *
 * Why RPCs and not a table read: service_role deliberately has NO `SELECT` on
 * `jobs` (0033 — the pipeline reaches the DB through RPCs only), so a direct
 * PostgREST read returns `42501 permission denied`. That is the design working,
 * not a misconfiguration; do not "fix" it by granting table SELECT.
 *
 * `eligibility_census` ships in 0040, so this script's §4e section only works
 * once 0040 is applied. 0040 is pure DDL and moves no row, so applying it to see
 * the preview is safe — that is deliberately step 1 of the runbook.
 *
 * NOTE the census models the SQL-side gate only. The OTHER half of §4e — reading
 * a "Remote - US" label onto the candidate axis — happens in the normalizer and
 * reaches stored rows only via a fetch:all. `npm run audit:country-leak` measures
 * that half against the live sources.
 *
 * Run: npm run audit:live-db
 */
import 'dotenv/config';
import { config } from '../config';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  throw new Error(
    'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set. Local creds live in ' +
      '.env.local, which plain `dotenv/config` does NOT read — run via ' +
      '`npm run audit:live-db`, which points DOTENV_CONFIG_PATH at it.',
  );
}

const headers = {
  apikey: key,
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
};

async function rpc<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    if (res.status === 404 || /could not find the function/i.test(text)) {
      throw new Error(
        `RPC ${name} not found (${res.status}). If this is eligibility_census, apply ` +
          `supabase/migrations/0040_out_of_scope_country_gate.sql first — it is step 1 ` +
          `of the §4e runbook and changes no data.`,
      );
    }
    throw new Error(`RPC ${name} -> ${res.status} ${text.slice(0, 300)}`);
  }
  return JSON.parse(text) as T;
}

interface SummaryRow {
  source_name: string;
  total: number;
  active: number;
  expired: number;
  last_seen_at: string | null;
}
interface CensusRow {
  country: string | null;
  source_name: string;
  status: string;
  stored: string;
  verdict_gate_off: string;
  verdict_gate_on: string;
  n: number;
}

function sum<T>(rows: T[], f: (r: T) => number): number {
  return rows.reduce((a, r) => a + f(r), 0);
}
/** Group by a key, summing the row counts. */
function group<T>(rows: T[], k: (r: T) => string, f: (r: T) => number): [string, number][] {
  const m = new Map<string, number>();
  for (const r of rows) m.set(k(r), (m.get(k(r)) ?? 0) + f(r));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
function table(rows: [string, number][], total: number, indent = '  ') {
  for (const [k, n] of rows) {
    const pct = total ? `${((100 * n) / total).toFixed(1).padStart(5)}%` : '';
    console.log(`${indent}${k.padEnd(34)} ${String(n).padStart(6)}  ${pct}`);
  }
}

async function main() {
  console.log('='.repeat(78));
  console.log('LIVE SUPABASE AUDIT — read-only (store_summary + eligibility_census)');
  console.log('='.repeat(78));

  // ---- 1. What is stored, and why the total looks big ---------------------
  const summary = await rpc<SummaryRow[]>('store_summary', {});
  const total = sum(summary, (r) => Number(r.total));
  const active = sum(summary, (r) => Number(r.active));
  const expired = sum(summary, (r) => Number(r.expired));

  console.log('\n-- stored rows per source --');
  console.log(`  ${'source'.padEnd(12)} ${'total'.padStart(6)} ${'active'.padStart(8)} ${'expired'.padStart(8)}   last_seen`);
  for (const r of summary) {
    console.log(
      `  ${r.source_name.padEnd(12)} ${String(r.total).padStart(6)} ${String(r.active).padStart(8)} ` +
        `${String(r.expired).padStart(8)}   ${(r.last_seen_at ?? '').slice(0, 19)}`,
    );
  }
  console.log(`  ${'-'.repeat(60)}`);
  console.log(
    `  ${'TOTAL'.padEnd(12)} ${String(total).padStart(6)} ${String(active).padStart(8)} ${String(expired).padStart(8)}`,
  );
  console.log(
    `\n  Only the ${active} ACTIVE rows can ever be served; the ${expired} expired ones are\n` +
      `  invisible to RLS and are deleted by prune_expired_jobs(30) on its own schedule.`,
  );

  // ---- 2. The §4e preview -------------------------------------------------
  const a = config.audience;
  const census = await rpc<CensusRow[]>('eligibility_census', {
    p_countries: a.countries,
    p_regions: a.regions,
    p_timezones: a.timezones,
    p_sponsor_countries: a.sponsorCountries,
    p_allow_unresolved_sponsor: a.allowUnresolvedSponsorCountry,
    p_serve_countries: a.serveCountries,
  });
  const act = census.filter((r) => r.status === 'active').map((r) => ({ ...r, n: Number(r.n) }));
  const nActive = sum(act, (r) => r.n);

  console.log('\n-- ACTIVE rows by STORED verdict --');
  table(group(act, (r) => r.stored, (r) => r.n), nActive);
  const servedStored = sum(act.filter((r) => r.stored !== 'ineligible'), (r) => r.n);
  console.log(`\n  SERVED today (what RLS shows) = ${servedStored}`);

  // Drift: stored vs the current rule with the gate OFF.
  const drift = act.filter((r) => r.stored !== r.verdict_gate_off);
  const nDrift = sum(drift, (r) => r.n);
  console.log('\n-- DRIFT: stored verdict vs current rule, §4e OFF --');
  console.log(`  rows disagreeing: ${nDrift}`);
  if (nDrift) {
    table(group(drift, (r) => `${r.stored} -> ${r.verdict_gate_off}`, (r) => r.n), nDrift);
    console.log('  (written by an older rule; only a recompute realigns them)');
  }

  // The §4e delta.
  const moved = act.filter((r) => r.verdict_gate_off !== r.verdict_gate_on);
  const nMoved = sum(moved, (r) => r.n);
  console.log(`\n${'='.repeat(78)}`);
  console.log(`§4e GATE DELTA on active rows: ${nMoved} would change`);
  console.log('='.repeat(78));
  table(group(moved, (r) => `${r.verdict_gate_off} -> ${r.verdict_gate_on}`, (r) => r.n), nMoved);
  console.log('\n  by source:');
  table(group(moved, (r) => r.source_name, (r) => r.n), nMoved);
  console.log('\n  by country:');
  table(group(moved, (r) => r.country ?? 'NULL', (r) => r.n).slice(0, 15), nMoved);

  const servedPre = act.filter((r) => r.verdict_gate_off !== 'ineligible');
  const servedPost = act.filter((r) => r.verdict_gate_on !== 'ineligible');
  const nPre = sum(servedPre, (r) => r.n);
  const nPost = sum(servedPost, (r) => r.n);
  const usPre = sum(servedPre.filter((r) => r.country === 'US'), (r) => r.n);
  const usPost = sum(servedPost.filter((r) => r.country === 'US'), (r) => r.n);
  console.log('\n-- served set (recompute only; excludes the normalizer half) --');
  console.log(`  before §4e: ${nPre}   (US: ${usPre})`);
  console.log(`  after  §4e: ${nPost}   (US: ${usPost})`);

  console.log('\n-- served set AFTER §4e, by country --');
  table(group(servedPost, (r) => r.country ?? 'NULL', (r) => r.n).slice(0, 15), nPost);

  const residual = servedPost.filter((r) => r.country === 'US');
  if (residual.length) {
    console.log('\n-- US rows STILL served after §4e (the residual) --');
    table(group(residual, (r) => `${r.source_name} / ${r.verdict_gate_on}`, (r) => r.n), usPost);
    console.log('\n  The REMOTE part of this is closed by the NORMALIZER half of §4e');
    console.log('  ("Remote - US" -> eligibility.countries), which lands on a fetch:all.');
  }
}

main().catch((e) => {
  console.error(String(e instanceof Error ? e.message : e));
  process.exit(1);
});

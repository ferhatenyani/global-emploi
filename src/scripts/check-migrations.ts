/**
 * Parse every file in supabase/migrations/ with the REAL PostgreSQL grammar
 * (libpg_query, compiled to WASM — the same parser the server uses), at both
 * levels that matter:
 *
 *   1. statement level  — `create function`, `grant`, `drop`, …
 *   2. plpgsql body     — the inside of every `$$ … $$`
 *
 * Level 2 is the point. A migration whose bodies are malformed still *reads*
 * fine and still has balanced `$$`, so eyeballing and brace-counting both pass
 * it; the server rejects it with a bare `42601 syntax error at end of input`
 * once you paste it. That is exactly how `0040` shipped with a duplicated
 * `begin` (an over-greedy regex spliced part of `0038`'s body into it), and it
 * is why this check exists rather than a hand-rolled structural one.
 *
 * ── The parser is an OPTIONAL, UNSAVED dependency, on purpose ───────────────
 * Install it only when you want to run this:
 *
 *     npm i --no-save pg-query-emscripten && npm run check:migrations
 *
 * `--no-save` is load-bearing. The root package.json is installed by CI with
 * **pnpm**, not npm (fetch-jobs / notify / probe-ats all run
 * `pnpm install --frozen-lockfile`), so ANY root dependency has to exist in
 * BOTH package-lock.json and pnpm-lock.yaml or every scheduled workflow dies
 * with ERR_PNPM_OUTDATED_LOCKFILE. Those three workflows also hold
 * SUPABASE_SERVICE_ROLE_KEY, and a WASM parser used by no runtime code has no
 * business being installed next to it. Keeping this out of the manifests costs
 * one command and buys back both problems.
 *
 * ⚠ A FRESH PARSER INSTANCE PER FILE IS REQUIRED. The emscripten module keeps
 * global state: after its first `parsePlpgsql` call, every subsequent call in
 * the same instance throws from inside the WASM heap. Reusing one instance made
 * 43 of 46 known-good migrations "fail" — a false alarm that looks exactly like
 * a real one. Do not "optimise" the init out of the loop.
 *
 * What this does NOT check: semantics. A migration can parse perfectly and still
 * reference a missing column, grant to a role that does not exist, or get the
 * logic wrong. This is a syntax gate, not a review.
 *
 * Run: npm run check:migrations
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PgQueryModule } from 'pg-query-emscripten';

const DIR = 'supabase/migrations';

const INSTALL_HINT =
  'The PostgreSQL parser is an optional, deliberately unsaved dependency.\n' +
  'Install it for this run only:\n\n' +
  '    npm i --no-save pg-query-emscripten && npm run check:migrations\n\n' +
  'Do NOT `npm i -D` it: CI installs the root package.json with pnpm, so a saved\n' +
  'dependency must also be in pnpm-lock.yaml or every scheduled workflow fails\n' +
  'with ERR_PNPM_OUTDATED_LOCKFILE.';

/** Load the parser factory, or explain how to get it. */
async function loadParser(): Promise<() => Promise<PgQueryModule>> {
  try {
    const mod = await import('pg-query-emscripten');
    return mod.default;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ERR_MODULE_NOT_FOUND' || /cannot find (package|module)/i.test(String(err))) {
      console.error(`${INSTALL_HINT}\n`);
      process.exit(1);
    }
    throw err;
  }
}

async function checkFile(
  init: () => Promise<PgQueryModule>,
  sql: string,
): Promise<{ ok: boolean; detail: string }> {
  try {
    // Fresh instance per file — see the header note. Not an optimisation target.
    const pg = await init();

    const stmt = pg.parse(sql);
    if (stmt.error) return { ok: false, detail: `statement: ${stmt.error.message ?? 'parse error'}` };

    const body = pg.parsePlpgsql(sql);
    if (body?.error) return { ok: false, detail: `plpgsql: ${body.error.message ?? 'parse error'}` };

    return { ok: true, detail: `${stmt.parse_tree?.stmts?.length ?? 0} statements` };
  } catch (err) {
    // The WASM parser throws (rather than returning an error) on some malformed
    // bodies — including the duplicated-`begin` case. A throw IS a rejection.
    return { ok: false, detail: `parser threw: ${(err as Error).message.slice(0, 80)}` };
  }
}

async function main() {
  const init = await loadParser();

  const files = readdirSync(DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  if (files.length === 0) throw new Error(`no .sql files under ${DIR}`);

  let failed = 0;
  for (const f of files) {
    const { ok, detail } = await checkFile(init, readFileSync(join(DIR, f), 'utf8'));
    if (!ok) {
      failed++;
      console.error(`  FAIL  ${f.padEnd(48)} ${detail}`);
    }
  }

  if (failed > 0) {
    console.error(`\n${failed} of ${files.length} migration(s) FAILED to parse.`);
    process.exit(1);
  }
  console.log(`All ${files.length} migrations parse cleanly (statements + plpgsql bodies).`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

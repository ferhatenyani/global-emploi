/**
 * Minimal ambient types for `pg-query-emscripten` (libpg_query compiled to WASM),
 * which ships no declarations. Only the surface `check-migrations.ts` uses is
 * described — deliberately narrow, so adding a call means adding a type here
 * rather than silently widening to `any`.
 */
declare module 'pg-query-emscripten' {
  export interface PgParseResult {
    error?: { message?: string };
    parse_tree?: { stmts?: unknown[] };
  }
  export interface PgQueryModule {
    /** Parse at statement level (create/grant/drop/...). */
    parse(sql: string): PgParseResult;
    /** Parse the inside of every `$$ ... $$` plpgsql body. */
    parsePlpgsql(sql: string): PgParseResult | undefined;
  }
  /**
   * Async factory. NOTE the module keeps global WASM state: call this once PER
   * FILE you parse — reusing an instance across `parsePlpgsql` calls throws from
   * inside the WASM heap. See check-migrations.ts.
   */
  const init: () => Promise<PgQueryModule>;
  export default init;
}

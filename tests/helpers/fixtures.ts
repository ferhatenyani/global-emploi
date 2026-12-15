import { readFileSync } from 'node:fs';

/**
 * Read a NON-JSON fixture (JSON ones are imported directly). Resolved from this
 * file's own URL so the path holds regardless of the working directory vitest
 * happens to be started from.
 */
export function readFixture(relativePath: string): string {
  return readFileSync(new URL(`../fixtures/${relativePath}`, import.meta.url), 'utf8');
}

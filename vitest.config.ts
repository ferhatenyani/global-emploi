import { defineConfig } from 'vitest/config';

// Hermetic pipeline tests (anti-drift safety net). Deterministic: pin the process
// timezone so any Date->ISO conversion in a normalizer is reproducible everywhere,
// regardless of the machine's local TZ. Module resolution matches src (Bundler /
// no file extensions) — vitest's esbuild resolver does this by default.
process.env.TZ = 'UTC';

export default defineConfig({
  test: {
    // Explicit imports from 'vitest' (no globals) — keeps test files self-describing
    // and avoids leaking test globals into the pipeline's tsc typecheck.
    globals: false,
    include: [
      'src/**/*.test.ts',
      // Security-invariant regression tests colocated with helpers in the apps
      // and shared packages. Narrow `.security.test.ts` suffix so we don't
      // accidentally pick up Next-specific / JSDOM tests that need a browser
      // environment. Adding a new gated helper? Drop `<name>.security.test.ts`
      // next to it and this glob will pick it up.
      'apps/**/*.security.test.ts',
      'packages/**/*.security.test.ts',
    ],
    environment: 'node',
  },
});

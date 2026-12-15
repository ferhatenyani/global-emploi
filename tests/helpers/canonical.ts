import { expect } from 'vitest';
import { CanonicalJobSchema, type CanonicalJob } from '../../src/types';

/**
 * Store-owned lifecycle fields (JobStore adds these; a normalizer must NEVER set
 * them — see CLAUDE.md "Lifecycle fields are owned by the store layer").
 */
const LIFECYCLE_FIELDS = ['first_seen_at', 'last_seen_at', 'status', 'expired_at'] as const;

/**
 * Contract assertion every normalizer output must satisfy: it is a zod-valid
 * CanonicalJob and carries none of the store-owned lifecycle fields.
 */
export function expectCanonical(job: CanonicalJob): void {
  const parsed = CanonicalJobSchema.safeParse(job);
  if (!parsed.success) {
    throw new Error(
      'normalizer output failed CanonicalJobSchema:\n' +
        JSON.stringify(parsed.error.issues, null, 2),
    );
  }
  for (const field of LIFECYCLE_FIELDS) {
    expect(job, `normalizer must not set store-owned lifecycle field "${field}"`).not.toHaveProperty(
      field,
    );
  }
}

/**
 * sendEmail — Resend Idempotency-Key behavior.
 *
 * The key MUST be a pure function of the exact request body. That is what makes a
 * 409 invalid_idempotent_request structurally impossible: Resend only 409s when the
 * SAME key is reused with a DIFFERENT body, so deriving the key FROM the body means
 *   * identical digest  => identical key  => an in-process 429/5xx retry, or a
 *     crash-rerun of the very same digest, dedupes safely (no double-send);
 *   * a re-windowed digest with MORE jobs has a different body  => a different key
 *     => it sends, instead of colliding with the smaller digest's key and 409-ing.
 *
 * (This pins the regression behind the GHA 409: keying on the window start `since`
 * gave a stable key but a growing body once the held window re-matched more jobs.)
 *
 * requestWithRetry is mocked, so no network is touched.
 */
import { createHash } from 'node:crypto';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { RequestOptions } from '../util/http';
import type { UserDigest, MatchRow } from './types';

vi.mock('../config', () => ({
  config: {
    notify: {
      resendApiKey: 'resend-test-key',
      fromEmail: 'GlobalEmploi <onboarding@resend.dev>',
      appUrl: undefined,
      maxJobsPerDigest: 8,
    },
  },
}));

vi.mock('../util/http', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../util/http')>();
  return { ...actual, requestWithRetry: vi.fn() };
});

import { requestWithRetry } from '../util/http';
import { renderDigest, sendEmail } from './email';

const mockRequest = vi.mocked(requestWithRetry);

/** Capture the options of each Resend POST and return a successful Response. */
function captureSends(): RequestOptions[] {
  const calls: RequestOptions[] = [];
  mockRequest.mockImplementation(async (_url: string, opts: RequestOptions = {}) => {
    calls.push(opts);
    return { status: 200, json: async () => ({ id: 'resend-id' }) } as unknown as Response;
  });
  return calls;
}

function row(fingerprint: string): MatchRow {
  return {
    user_id: 'user-a',
    email: 'user-a@example.com',
    full_name: 'Test User',
    job_fingerprint: fingerprint,
    title: `Job ${fingerprint}`,
    company: 'Acme',
    city: null,
    country: null,
    is_remote: 'remote',
    source_name: 'remotive',
    source_url: null,
    posted_date: null,
    first_seen_at: '2026-06-30T00:30:00.000Z',
  };
}

function digest(email: string, fingerprints: string[]): UserDigest {
  return { userId: 'user-a', email, fullName: 'Test User', jobs: fingerprints.map(row) };
}

const keyOf = (opts: RequestOptions) => (opts.headers as Record<string, string>)['Idempotency-Key'];

beforeEach(() => {
  mockRequest.mockReset();
});

describe('sendEmail — idempotency key', () => {
  it('derives the key from the exact request body (key === sha1(body))', async () => {
    const calls = captureSends();
    const email = renderDigest(digest('user-a@example.com', ['job-1']));

    await sendEmail('user-a@example.com', email);

    const sent = calls[0]!;
    const expected = createHash('sha1').update(sent.body as string).digest('hex');
    expect(keyOf(sent)).toBe(expected);
  });

  it('is identical for the same digest across two sends (safe dedupe, no double-send)', async () => {
    const calls = captureSends();
    const email = renderDigest(digest('user-a@example.com', ['job-1', 'job-2']));

    await sendEmail('user-a@example.com', email);
    await sendEmail('user-a@example.com', email);

    expect(keyOf(calls[0]!)).toBe(keyOf(calls[1]!));
    expect(calls[0]!.body).toBe(calls[1]!.body);
  });

  it('differs once the digest matches MORE jobs (re-windowed body => new key, never 409)', async () => {
    const calls = captureSends();
    const small = renderDigest(digest('user-a@example.com', ['job-1']));
    const grown = renderDigest(digest('user-a@example.com', ['job-1', 'job-2']));

    await sendEmail('user-a@example.com', small);
    await sendEmail('user-a@example.com', grown);

    expect(keyOf(calls[0]!)).not.toBe(keyOf(calls[1]!));
  });

  it('differs per recipient (body carries the address)', async () => {
    const calls = captureSends();
    const email = renderDigest(digest('user-a@example.com', ['job-1']));

    await sendEmail('user-a@example.com', email);
    await sendEmail('user-b@example.com', email);

    expect(keyOf(calls[0]!)).not.toBe(keyOf(calls[1]!));
  });

  it('honors an explicit override key (e.g. for tests/callers)', async () => {
    const calls = captureSends();
    const email = renderDigest(digest('user-a@example.com', ['job-1']));

    await sendEmail('user-a@example.com', email, undefined, 'explicit-key');

    expect(keyOf(calls[0]!)).toBe('explicit-key');
  });
});

/**
 * Security regression: sameOrigin CSRF-adjacent guard on POST routes.
 *
 * SameSite=Lax cookies already block cross-site POSTs from sending our auth
 * cookie, but sameOrigin is the belt-and-suspenders check: even if a future
 * Supabase SDK default flipped SameSite to None, this would still refuse the
 * request. Test that it enforces host equality on origin OR referer and
 * fails closed when neither is present.
 */
import { describe, expect, it } from 'vitest';
import { sameOrigin } from './rate-limit';

function req(headers: Record<string, string>): Request {
  // Minimal Request stand-in — sameOrigin only reads headers.
  return new Request('https://app.example/x', { headers });
}

describe('sameOrigin', () => {
  it('accepts same-host origin', () => {
    expect(sameOrigin(req({ host: 'app.example', origin: 'https://app.example' }))).toBe(
      true,
    );
  });
  it('rejects cross-host origin', () => {
    expect(
      sameOrigin(req({ host: 'app.example', origin: 'https://evil.example' })),
    ).toBe(false);
  });
  it('falls back to referer when origin is absent', () => {
    expect(
      sameOrigin(req({ host: 'app.example', referer: 'https://app.example/x' })),
    ).toBe(true);
    expect(
      sameOrigin(req({ host: 'app.example', referer: 'https://evil.example/x' })),
    ).toBe(false);
  });
  it('fails closed when neither origin nor referer is present', () => {
    expect(sameOrigin(req({ host: 'app.example' }))).toBe(false);
  });
  it('fails closed when host is missing', () => {
    expect(sameOrigin(req({ origin: 'https://app.example' }))).toBe(false);
  });
  it('rejects malformed origin/referer without throwing', () => {
    expect(sameOrigin(req({ host: 'app.example', origin: 'not-a-url' }))).toBe(false);
    expect(sameOrigin(req({ host: 'app.example', referer: 'not-a-url' }))).toBe(false);
  });
});

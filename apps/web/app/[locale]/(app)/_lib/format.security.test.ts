/**
 * Security regression: apply-link scheme allowlist + source-attribution rel.
 *
 * safeExternalUrl is the DOM-XSS gate on every source_url that ever reaches
 * an <a href> or window.open target in the app. externalLinkRel enforces the
 * source-compliance rule from CLAUDE.md: dofollow for RemoteOK (their ToS)
 * and nofollow everywhere else. Both belong to the same class of "one line
 * of drift = a real regression" invariants.
 */
import { describe, expect, it } from 'vitest';
import { externalLinkRel, safeExternalUrl } from './format';

describe('safeExternalUrl — scheme allowlist', () => {
  it('blocks javascript: (DOM-XSS via href)', () => {
    expect(safeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(safeExternalUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(safeExternalUrl('  javascript:alert(1)  ')).toBeNull();
  });
  it('blocks data:', () => {
    expect(safeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
  });
  it('blocks exotic schemes', () => {
    expect(safeExternalUrl('vbscript:msgbox')).toBeNull();
    expect(safeExternalUrl('file:///etc/passwd')).toBeNull();
    expect(safeExternalUrl('ftp://x')).toBeNull();
  });
  it('blocks malformed strings', () => {
    expect(safeExternalUrl('not a url')).toBeNull();
    expect(safeExternalUrl('')).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl(undefined)).toBeNull();
  });
  it('preserves valid http(s) URLs', () => {
    expect(safeExternalUrl('http://ok.example')).toBe('http://ok.example');
    expect(safeExternalUrl('https://ok.example/path?q=1')).toBe(
      'https://ok.example/path?q=1',
    );
  });
});

describe('externalLinkRel — source-attribution policy', () => {
  it('adds nofollow to every source EXCEPT remoteok', () => {
    expect(externalLinkRel('remotive')).toBe('noopener noreferrer nofollow');
    expect(externalLinkRel('himalayas')).toBe('noopener noreferrer nofollow');
    expect(externalLinkRel('jobicy')).toBe('noopener noreferrer nofollow');
    expect(externalLinkRel('arbeitnow')).toBe('noopener noreferrer nofollow');
    expect(externalLinkRel('ats')).toBe('noopener noreferrer nofollow');
    expect(externalLinkRel(null)).toBe('noopener noreferrer nofollow');
    expect(externalLinkRel(undefined)).toBe('noopener noreferrer nofollow');
  });
  it('strips nofollow for remoteok (their ToS requires dofollow)', () => {
    expect(externalLinkRel('remoteok')).toBe('noopener noreferrer');
  });
});

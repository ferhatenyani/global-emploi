/**
 * Security regression: avatar scheme allowlist.
 *
 * Avatars come from third-party profile stores (Gravatar, Supabase Storage,
 * inline data-URI previews). The allowlist policy — https + data:image/ only —
 * is enforced by safeAvatarSrc(); this test locks the policy against drift.
 */
import { describe, expect, it } from 'vitest';
import { safeAvatarSrc } from './avatar-src';

describe('safeAvatarSrc — scheme allowlist', () => {
  it('accepts https URLs', () => {
    expect(safeAvatarSrc('https://gravatar.com/avatar/abc')).toBe(
      'https://gravatar.com/avatar/abc',
    );
  });
  it('accepts data:image/* URIs', () => {
    expect(safeAvatarSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(
      'data:image/png;base64,iVBORw0KGgo=',
    );
    expect(safeAvatarSrc('data:image/jpeg,foo')).toBe('data:image/jpeg,foo');
    expect(safeAvatarSrc('data:image/svg+xml;base64,PHN2Zw==')).toBe(
      'data:image/svg+xml;base64,PHN2Zw==',
    );
  });
  it('blocks http (mixed content + tracking-pixel risk)', () => {
    expect(safeAvatarSrc('http://cdn.example/a.png')).toBeNull();
  });
  it('blocks non-image data URIs', () => {
    expect(safeAvatarSrc('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeAvatarSrc('data:application/json,{}')).toBeNull();
  });
  it('blocks javascript:', () => {
    expect(safeAvatarSrc('javascript:alert(1)')).toBeNull();
  });
  it('blocks other exotics', () => {
    expect(safeAvatarSrc('file:///etc/passwd')).toBeNull();
    expect(safeAvatarSrc('vbscript:msgbox')).toBeNull();
    expect(safeAvatarSrc('ftp://cdn.example/a.png')).toBeNull();
  });
  it('handles null/undefined/empty', () => {
    expect(safeAvatarSrc(null)).toBeNull();
    expect(safeAvatarSrc(undefined)).toBeNull();
    expect(safeAvatarSrc('')).toBeNull();
  });
  it('handles malformed URLs without throwing', () => {
    expect(safeAvatarSrc('not a url')).toBeNull();
  });
});

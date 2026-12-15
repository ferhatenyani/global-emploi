import { describe, expect, it } from 'vitest';
import { stripHtml } from './html';

describe('stripHtml', () => {
  it('does not throw on out-of-range numeric entities (> U+10FFFF)', () => {
    expect(() => stripHtml('a &#11000000; b')).not.toThrow();
    // The overflowing token is left raw rather than decoded.
    expect(stripHtml('a &#11000000; b')).toBe('a &#11000000; b');
  });

  it('still decodes a valid numeric entity', () => {
    expect(stripHtml('caf&#233;')).toBe('café');
  });

  it('leaves tags/whitespace behavior unchanged on a normal string', () => {
    expect(stripHtml('<p>Hello   world</p><br><div>next</div>')).toBe('Hello world\nnext');
  });
});

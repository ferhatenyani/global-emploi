/**
 * Minimal HTML → plain text. Board descriptions routinely contain HTML/entities;
 * we store plain text in `description` and keep the original inside `raw_json`.
 * Deliberately dependency-free and conservative.
 */
const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&eacute;': 'é',
  '&egrave;': 'è',
  '&agrave;': 'à',
  '&ccedil;': 'ç',
};

export function stripHtml(input: string | null | undefined): string | null {
  if (input == null) return null;
  let text = String(input);
  // Drop script/style blocks entirely.
  text = text.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  // Turn common block/break tags into newlines so structure survives.
  text = text.replace(/<\s*br\s*\/?>/gi, '\n');
  text = text.replace(/<\/\s*(p|div|li|tr|h[1-6])\s*>/gi, '\n');
  // Strip all remaining tags.
  text = text.replace(/<[^>]+>/g, ' ');
  // Decode the most common entities. Guard the code point: String.fromCodePoint
  // throws RangeError above U+10FFFF, and a single bad row must not sink the batch.
  text = text.replace(/&#(\d+);/g, (m, n) => {
    const cp = Number(n);
    return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m; // leave the raw token on overflow
  });
  text = text.replace(/&[a-zA-Z#0-9]+;/g, (m) => ENTITIES[m.toLowerCase()] ?? m);
  // Collapse whitespace but keep paragraph breaks.
  text = text.replace(/[ \t\f\v]+/g, ' ');
  text = text.replace(/\s*\n\s*/g, '\n').replace(/\n{3,}/g, '\n\n');
  text = text.trim();
  return text.length ? text : null;
}

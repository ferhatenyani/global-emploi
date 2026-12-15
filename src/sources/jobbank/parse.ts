import { createLogger } from '../../util/logger';
import type { JobBankFeedEntry } from './types';

const log = createLogger('jobbank:parse');

/**
 * Parse Job Bank's Atom feed into flat entries.
 *
 * ── Why a scoped extractor and not an XML library ──────────────────────────
 * This runs against a government endpoint we do not control, so the parser is
 * part of the attack surface. A general XML parser has to be configured to
 * refuse DTDs, external entities and entity expansion (XXE / billion-laughs);
 * getting that wrong is silent. This module instead reads a FIXED set of
 * elements with anchored patterns and expands only the five predefined XML
 * entities plus numeric character references — there is no code path that can
 * resolve an external or custom entity, so there is nothing to misconfigure.
 * It also keeps the pipeline dependency-free (no XML parser in package.json).
 *
 * A payload carrying a DTD is rejected outright rather than parsed defensively:
 * Atom feeds have no legitimate reason to declare one, so its presence means the
 * response is not the document we think it is.
 */

/** Atom feeds don't declare DTDs. One appearing means this isn't our document. */
const DOCTYPE_RE = /<!(?:DOCTYPE|ENTITY)\b/i;

const ENTRY_RE = /<entry\b[^>]*>([\s\S]*?)<\/entry>/g;
const LINK_RE = /<link\b([^>]*)\/?>/g;
const HREF_ATTR_RE = /\bhref\s*=\s*"([^"]*)"/i;
const REL_ALTERNATE_RE = /\brel\s*=\s*"alternate"/i;

/**
 * The `<summary>` is an HTML blob of `<strong>Label:</strong> value<br />`
 * pairs. Read it as label→value pairs rather than by position, so a reordered
 * or added field degrades to "that field is missing" instead of shifting every
 * value by one.
 */
const SUMMARY_FIELD_RE = /<strong>\s*([^<:]+?)\s*:\s*<\/strong>\s*([^<]*)/g;

/** `<id>…jobSearchRSSfeed?id=3620572</id>` — the structural job-number carrier. */
const ID_QUERY_RE = /[?&]id=(\d+)/;

/**
 * Hard ceiling on entries taken from one response. The endpoint returns at most
 * ~100 (see FEED_MAX_ENTRIES in feed.ts); this is the independent guard against
 * an unexpectedly huge body turning into unbounded work.
 */
const MAX_ENTRIES = 500;

export function parseJobBankFeed(xml: string): JobBankFeedEntry[] {
  if (DOCTYPE_RE.test(xml)) {
    throw new Error('Job Bank feed: response declares a DTD/ENTITY — refusing to parse');
  }

  const entries: JobBankFeedEntry[] = [];
  let skipped = 0;

  for (const match of xml.matchAll(ENTRY_RE)) {
    if (entries.length >= MAX_ENTRIES) {
      log.warn(`entry cap reached (${MAX_ENTRIES}) — ignoring the rest of the response`);
      break;
    }
    const entry = parseEntry(match[1] ?? '');
    if (entry) entries.push(entry);
    else skipped++;
  }

  if (skipped > 0) log.warn(`${skipped} entr(ies) skipped (no usable job number)`);
  log.info(`parsed ${entries.length} entr(ies)`);
  return entries;
}

function parseEntry(inner: string): JobBankFeedEntry | null {
  const fields = summaryFields(tagText(inner, 'summary'));

  // Two independent carriers for the job number: the <id> URL (structural) and
  // the summary's "Job number" label (display). Prefer the structural one and
  // fall back, so a change to either alone doesn't drop the row.
  const jobNumber =
    ID_QUERY_RE.exec(tagText(inner, 'id') ?? '')?.[1] ?? digitsOnly(fields.get('job number'));
  if (!jobNumber) return null; // can't fingerprint it — skip (counted by the caller)

  return {
    jobNumber,
    title: clean(tagText(inner, 'title')),
    url: alternateHref(inner),
    updated: clean(tagText(inner, 'updated')),
    locationLabel: clean(fields.get('location')),
    employer: clean(fields.get('employer')),
    salaryLabel: clean(fields.get('salary')),
  };
}

/**
 * The elements we read, as LITERAL regexes rather than one built from a
 * template string. Building `new RegExp(`<${tag}\b…`)` from a template literal
 * turns `\b` into a backspace character and `\s` into "s", so the pattern
 * silently matches nothing — a bug that type-checks and reads correctly.
 */
const TAG_RE = {
  title: /<title\b[^>]*>([\s\S]*?)<\/title>/i,
  id: /<id\b[^>]*>([\s\S]*?)<\/id>/i,
  updated: /<updated\b[^>]*>([\s\S]*?)<\/updated>/i,
  summary: /<summary\b[^>]*>([\s\S]*?)<\/summary>/i,
} as const;

/** Text content of the first matching element, CDATA unwrapped and unescaped. */
function tagText(inner: string, tag: keyof typeof TAG_RE): string | null {
  const raw = TAG_RE[tag].exec(inner)?.[1];
  return raw === undefined ? null : decodeXml(unwrapCdata(raw));
}

/** The `<link rel="alternate">` href — the canonical public posting URL. */
function alternateHref(inner: string): string | null {
  for (const match of inner.matchAll(LINK_RE)) {
    const attrs = match[1] ?? '';
    if (!REL_ALTERNATE_RE.test(attrs)) continue;
    const href = HREF_ATTR_RE.exec(attrs)?.[1];
    if (href) return decodeXml(href);
  }
  return null;
}

/** Lower-cased label → value map read out of the summary's HTML blob. */
function summaryFields(summary: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!summary) return out;
  for (const match of summary.matchAll(SUMMARY_FIELD_RE)) {
    const label = (match[1] ?? '').trim().toLowerCase();
    if (label && !out.has(label)) out.set(label, (match[2] ?? '').trim());
  }
  return out;
}

function unwrapCdata(raw: string): string {
  const m = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(raw);
  return m ? (m[1] ?? '') : raw;
}

/**
 * Expand ONLY the five predefined XML entities and numeric character
 * references. Anything else (`&nbsp;`, a custom entity) is left as literal
 * text — deliberately: resolving arbitrary entity names is the XXE foothold.
 */
function decodeXml(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&'); // last, so "&amp;lt;" yields "&lt;" not "<"
}

function safeCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

function clean(v: string | null | undefined): string | null {
  const t = (v ?? '').replace(/\s+/g, ' ').trim();
  return t === '' ? null : t;
}

function digitsOnly(v: string | undefined): string | undefined {
  const m = /(\d+)/.exec(v ?? '');
  return m?.[1];
}

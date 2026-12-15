import { describe, it, expect } from 'vitest';
import { parseJobBankFeed } from './parse';
import { readFixture } from '../../../tests/helpers/fixtures';

const FEED = readFixture('jobbank/feed.atom.xml');

describe('parseJobBankFeed (golden fixture — real Job Bank payload)', () => {
  const entries = parseJobBankFeed(FEED);

  it('reads every entry in the feed', () => {
    expect(entries).toHaveLength(8);
  });

  it('pulls each field out of the summary blob by LABEL, not position', () => {
    const first = entries[0]!;
    expect(first).toEqual({
      jobNumber: '3620572',
      title: 'dental assistant',
      url: 'https://www.jobbank.gc.ca/jobsearch/jobposting/50143920',
      updated: '2026-08-24T03:51:00Z',
      locationLabel: 'Bedford (NS)',
      employer: 'Larry Uteck Dentistry',
      salaryLabel: '$30.00 hourly',
    });
  });

  it('takes the job number from the <id> URL, not the posting-URL id', () => {
    // The two id spaces are unrelated: <id>?id=3620572 is the stable job number,
    // /jobposting/50143920 is the page. Confusing them would fingerprint on a
    // value that changes when a posting is re-published.
    const first = entries[0]!;
    expect(first.jobNumber).toBe('3620572');
    expect(first.url).toContain('50143920');
  });

  it('preserves non-ASCII and apostrophes from CDATA', () => {
    const quebec = entries.find((e) => e.locationLabel?.startsWith('Témiscaming'));
    expect(quebec?.locationLabel).toBe('Témiscaming (QC)');
    expect(entries[1]!.employer).toBe("Nani's Esthetics and Laser Center Inc.");
  });
});

describe('parseJobBankFeed — hostile and malformed input', () => {
  it('refuses a payload that declares a DTD (XXE / entity-expansion vector)', () => {
    const withDoctype =
      '<?xml version="1.0"?><!DOCTYPE feed [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>' +
      '<feed><entry><id>?id=1</id></entry></feed>';
    expect(() => parseJobBankFeed(withDoctype)).toThrow(/DTD\/ENTITY/);
  });

  it('refuses a payload declaring an ENTITY without a DOCTYPE', () => {
    expect(() => parseJobBankFeed('<!ENTITY a "b"><feed></feed>')).toThrow(/DTD\/ENTITY/);
  });

  it('expands only the predefined entities — a custom one stays literal text', () => {
    const xml =
      '<feed><entry><id>https://x/?id=42</id>' +
      '<title>R&amp;D &lt;lead&gt; &#233; &nbsp; &xxe;</title></entry></feed>';
    const [entry] = parseJobBankFeed(xml);
    expect(entry!.title).toBe('R&D <lead> é &nbsp; &xxe;');
  });

  it('does not double-decode: "&amp;lt;" yields "&lt;", never "<"', () => {
    const xml = '<feed><entry><id>?id=7</id><title>a &amp;lt; b</title></entry></feed>';
    expect(parseJobBankFeed(xml)[0]!.title).toBe('a &lt; b');
  });

  it('skips an entry with no usable job number instead of failing the batch', () => {
    const xml =
      '<feed>' +
      '<entry><title>no id here</title></entry>' +
      '<entry><id>https://x/?id=99</id><title>keeper</title></entry>' +
      '</feed>';
    const entries = parseJobBankFeed(xml);
    expect(entries).toHaveLength(1);
    expect(entries[0]!.jobNumber).toBe('99');
  });

  it('falls back to the summary label when the <id> URL carries no id', () => {
    const xml =
      '<feed><entry><id>https://www.jobbank.gc.ca/feed</id>' +
      '<summary><![CDATA[<strong>Job number:</strong> 3654449<br />]]></summary>' +
      '</entry></feed>';
    expect(parseJobBankFeed(xml)[0]!.jobNumber).toBe('3654449');
  });

  it('picks the rel="alternate" link even when other links are present', () => {
    const xml =
      '<feed><entry><id>?id=5</id>' +
      '<link rel="self" href="https://www.jobbank.gc.ca/self"/>' +
      '<link type="text/html" rel="alternate" href="https://www.jobbank.gc.ca/jobsearch/jobposting/1"/>' +
      '</entry></feed>';
    expect(parseJobBankFeed(xml)[0]!.url).toBe('https://www.jobbank.gc.ca/jobsearch/jobposting/1');
  });

  it('returns nothing for an empty or entry-less document', () => {
    expect(parseJobBankFeed('')).toEqual([]);
    expect(parseJobBankFeed('<feed><title>none</title></feed>')).toEqual([]);
  });

  it('missing summary fields become null, not empty strings', () => {
    const xml = '<feed><entry><id>?id=8</id><title>bare</title></entry></feed>';
    const entry = parseJobBankFeed(xml)[0]!;
    expect(entry.employer).toBeNull();
    expect(entry.locationLabel).toBeNull();
    expect(entry.salaryLabel).toBeNull();
    expect(entry.url).toBeNull();
  });
});

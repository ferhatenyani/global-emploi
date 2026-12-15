import { describe, it, expect } from 'vitest';
import { buildFeedUrl, FEED_MAX_ENTRIES } from './feed';

describe('buildFeedUrl', () => {
  it('always pins the foreign-candidate filter and newest-first ordering', () => {
    const url = new URL(buildFeedUrl());
    // fglo=1 is the entire premise of this source (ARCHITECTURE.md 4f). Without
    // it the feed is domestic inventory the audience cannot take.
    expect(url.searchParams.get('fglo')).toBe('1');
    expect(url.searchParams.get('sort')).toBe('D');
    expect(url.origin).toBe('https://www.jobbank.gc.ca');
    expect(url.pathname).toBe('/jobsearch/feed/jobSearchRSSfeed');
    expect(url.searchParams.get('searchstring')).toBeNull();
    expect(url.searchParams.get('fprov')).toBeNull();
  });

  it('encodes a query rather than concatenating it into the URL', () => {
    const url = new URL(buildFeedUrl({ query: 'food service & cook' }));
    expect(url.searchParams.get('searchstring')).toBe('food service & cook');
    expect(url.search).toContain('searchstring=food+service+%26+cook');
    // The injected ampersand must not have become a second parameter.
    expect(url.searchParams.get('cook')).toBeNull();
  });

  it('cannot be steered off-host by a crafted query', () => {
    const url = new URL(buildFeedUrl({ query: 'x#@evil.example.com/' }));
    expect(url.hostname).toBe('www.jobbank.gc.ca');
    expect(url.protocol).toBe('https:');
  });

  it('normalizes a province code and rejects one that is not Canadian', () => {
    expect(new URL(buildFeedUrl({ province: 'on' })).searchParams.get('fprov')).toBe('ON');
    expect(() => buildFeedUrl({ province: 'XX' })).toThrow(/unknown province/i);
    expect(() => buildFeedUrl({ province: 'etc/passwd' })).toThrow(/unknown province/i);
  });

  it('treats blank query and province as absent', () => {
    const url = new URL(buildFeedUrl({ query: '   ', province: '  ' }));
    expect(url.searchParams.get('searchstring')).toBeNull();
    expect(url.searchParams.get('fprov')).toBeNull();
  });

  it('publishes the measured response ceiling used to detect truncation', () => {
    expect(FEED_MAX_ENTRIES).toBe(100);
  });
});

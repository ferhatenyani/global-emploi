import dns from 'node:dns';

/**
 * Server-side network bootstrap for the fetch scripts.
 *
 * Why: some hosts (and some sandbox/CI networks) advertise an IPv6/NAT64 address
 * that black-holes or times out, while IPv4 works fine. Node's fetch (undici)
 * prefers IPv6 by default, so it intermittently hangs where curl (IPv4) doesn't.
 * Preferring IPv4 makes the scrapers reliable on those networks.
 *
 * IMPORTANT: this is a process-global side effect, so it is called ONLY from the
 * CLI entry points (src/scripts/*), never from library code that the future
 * Next.js app imports. Override with DNS_RESULT_ORDER=verbatim|ipv6first.
 */
export function bootstrapNet(): void {
  const order = (process.env.DNS_RESULT_ORDER ?? 'ipv4first') as
    | 'ipv4first'
    | 'ipv6first'
    | 'verbatim';
  try {
    dns.setDefaultResultOrder(order);
  } catch {
    // Older Node without this API — safe to ignore.
  }
}

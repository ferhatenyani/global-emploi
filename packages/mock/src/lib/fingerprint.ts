// Same fingerprint shape as the backend (sha1 of source_name + ':' + source_external_id).
// We don't need real cryptographic strength here, so we use a tiny FNV-1a 32-bit
// hash for stable, fast hex IDs. The backend will overwrite these once jobs are
// re-fetched from real sources.
export function fingerprintFor(source: string, externalId: string): string {
  const input = `${source}:${externalId}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = (hash + ((hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24))) >>> 0;
  }
  return ('00000000' + hash.toString(16)).slice(-8) + ('00000000' + (hash * 2654435761 >>> 0).toString(16)).slice(-8);
}

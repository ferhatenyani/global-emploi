/**
 * Scheme allowlist for avatar `src`.
 *
 * Avatars come from third-party profile stores (Gravatar, Supabase Storage,
 * inline data-URI previews). Gate to https:// and data:image/… only. Blocks
 * http:// (mixed content + tracking pixel), javascript:, arbitrary data:,
 * file:, and every other exotic. Matches the safeExternalUrl posture used
 * for apply-links elsewhere in the app.
 *
 * Extracted into its own .ts (not the .tsx) so the security regression test
 * (avatar.security.test.ts) can import it under a vitest config that has no
 * JSX transformer.
 */
export function safeAvatarSrc(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') return trimmed;
    if (parsed.protocol === 'data:' && /^data:image\/[a-z0-9.+-]+[,;]/i.test(trimmed)) {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
}

import Image from 'next/image';
import { cn } from '@jobmarket/ui';

export interface LogoProps {
  className?: string;
  /**
   * `light` (default) — white pill, dark text, blue period. For light and
   * varied surfaces (auth, admin sidebar, marketing hero context).
   * `dark` — black pill, white text, blue period. For the marketing nav
   * and footer.
   */
  variant?: 'light' | 'dark';
  /**
   * Legacy prop from earlier revisions. The current brand asset is a single
   * wordmark pill; there is no glyph-only mode. Preserved for source
   * compatibility; intentionally ignored.
   */
  glyphOnly?: boolean;
}

/**
 * GlobalEmploi brand mark. Renders one of two SVGs:
 *   `/globalemploi-logo.svg`      — light pill (white bg, dark text)
 *   `/globalemploi-logo-dark.svg` — dark pill  (black bg, white text)
 * Both share the wordmark "GlobalEmploi" in Poppins-700 with a blue (#1A88FF)
 * trailing period. Native aspect ratio 320:96 (≈ 3.33:1).
 */
export function Logo({ className, variant = 'light', glyphOnly: _glyphOnly = false }: LogoProps) {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  void _glyphOnly;
  const src = variant === 'dark' ? '/globalemploi-logo-dark.svg' : '/globalemploi-logo.svg';
  return (
    <span
      aria-hidden="true"
      className={cn('relative inline-flex h-8 items-center sm:h-9', className)}
    >
      <Image
        src={src}
        alt="GlobalEmploi"
        width={320}
        height={96}
        priority
        className="h-full w-auto"
      />
    </span>
  );
}

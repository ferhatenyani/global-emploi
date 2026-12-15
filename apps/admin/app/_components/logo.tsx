import Image from 'next/image';
import { cn } from '@jobmarket/ui';

export interface LogoProps {
  className?: string;
  /**
   * `light` (default) — white pill, dark text, blue period.
   * `dark` — black pill, white text, blue period.
   */
  variant?: 'light' | 'dark';
}

/**
 * GlobalEmploi brand mark. Mirrors the web app's Logo component; both apps
 * ship the same two SVGs under `public/`. Native aspect ratio 320:96.
 */
export function Logo({ className, variant = 'light' }: LogoProps) {
  const src = variant === 'dark' ? '/globalemploi-logo-dark.svg' : '/globalemploi-logo.svg';
  return (
    <span
      aria-hidden="true"
      className={cn('relative inline-flex h-7 items-center', className)}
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

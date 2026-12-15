import { getTranslations } from 'next-intl/server';
import { cn } from '@jobmarket/ui';

/**
 * Compact source ticker: 7 public job-board sources rendered as initials in
 * tonal chips, looped into a CSS-only marquee. The list is duplicated once
 * inline so the keyframe can translate `-50%` for a seamless loop. Pauses on
 * hover and disables under `prefers-reduced-motion`.
 */

interface Source {
  name: string;
  initials: string;
  /** Display tint applied to the badge chip. */
  tint: 'blue' | 'purple' | 'red' | 'green' | 'orange' | 'cyan' | 'rose' | 'slate' | 'amber';
}

const SOURCES: Source[] = [
  { name: 'Jobicy', initials: 'Jy', tint: 'green' },
  { name: 'Himalayas', initials: 'Hm', tint: 'cyan' },
  { name: 'Arbeitnow', initials: 'An', tint: 'orange' },
  { name: 'Remotive', initials: 'Rv', tint: 'rose' },
  { name: 'RemoteOK', initials: 'Ro', tint: 'slate' },
  { name: 'ATS', initials: 'ATS', tint: 'amber' },
  { name: 'Job Bank', initials: 'JB', tint: 'blue' },
];

const TINTS: Record<Source['tint'], string> = {
  blue: 'bg-primary-50 text-primary-700 ring-primary-100 dark:bg-primary-500/10 dark:text-primary-300 dark:ring-primary-500/20',
  purple:
    'bg-[#F3EFFE] text-[#5B3FBC] ring-[#E6DEFB] dark:bg-[#5B3FBC]/15 dark:text-[#C9BCF9] dark:ring-[#5B3FBC]/25',
  red: 'bg-error-50 text-error-700 ring-error-100 dark:bg-error-500/10 dark:text-error-300 dark:ring-error-500/20',
  green:
    'bg-success-50 text-success-700 ring-success-100 dark:bg-success-500/10 dark:text-success-300 dark:ring-success-500/20',
  orange:
    'bg-warning-50 text-warning-700 ring-warning-100 dark:bg-warning-500/10 dark:text-warning-300 dark:ring-warning-500/20',
  cyan: 'bg-info-50 text-info-700 ring-info-100 dark:bg-info-500/10 dark:text-info-300 dark:ring-info-500/20',
  rose: 'bg-[#FEEFF3] text-[#B11C46] ring-[#FBD8E1] dark:bg-[#B11C46]/15 dark:text-[#F7B3C2] dark:ring-[#B11C46]/25',
  slate:
    'bg-neutral-100 text-neutral-700 ring-neutral-200 dark:bg-neutral-800 dark:text-neutral-200 dark:ring-neutral-700',
  amber:
    'bg-[#FFF4DC] text-[#7A4A0A] ring-[#FBE5B5] dark:bg-[#7A4A0A]/20 dark:text-[#F2C77A] dark:ring-[#7A4A0A]/35',
};

function SourceChip({ source }: { source: Source }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-surface px-3 py-1.5 ring-1 ring-border">
      <span
        className={cn(
          'inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold ring-1',
          TINTS[source.tint],
        )}
      >
        {source.initials}
      </span>
      <span className="text-sm font-medium text-text-secondary">{source.name}</span>
    </span>
  );
}

export async function SourceTicker({ id }: { id?: string }) {
  const t = await getTranslations('marketing.sourceTicker');
  return (
    <section
      id={id}
      aria-labelledby="source-ticker-heading"
      className="relative border-y border-border/60 bg-surface/60 py-10 sm:py-12"
    >
      <p
        id="source-ticker-heading"
        className="mx-auto mb-6 max-w-7xl px-4 text-center text-xs font-medium uppercase tracking-[0.16em] text-text-tertiary sm:px-6 lg:px-8"
      >
        {t('heading')}
      </p>

      <div
        className="group/marquee relative overflow-hidden"
        style={{
          maskImage:
            'linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)',
          WebkitMaskImage:
            'linear-gradient(to right, transparent, #000 8%, #000 92%, transparent)',
        }}
      >
        <div
          className={cn(
            'flex w-max items-center gap-3 pr-3',
            '[animation:src-marquee_38s_linear_infinite]',
            'group-hover/marquee:[animation-play-state:paused]',
            'motion-reduce:!animate-none',
          )}
        >
          {[...SOURCES, ...SOURCES].map((s, i) => (
            <SourceChip key={`${s.name}-${i}`} source={s} />
          ))}
        </div>
      </div>

      <style>{`
        @keyframes src-marquee {
          from { transform: translateX(0); }
          to   { transform: translateX(-50%); }
        }
      `}</style>
    </section>
  );
}

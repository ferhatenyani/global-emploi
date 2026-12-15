'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { Link } from '@/i18n/navigation';

/*
 * JobsTicker — 4-slot vertical marquee, GPU-only.
 *
 * Old implementation used AnimatePresence + spring layout, which triggered
 * a full layout animation on 4 cards every 1.3 s. On low-end phones the
 * layout+repaint budget was blown every tick.
 *
 * New implementation:
 *   – One long strip of all cards + a repeat of the first 4 for a seamless
 *     wrap.
 *   – The strip is `transform: translate3d(0, -offset, 0)` — compositor-only,
 *     no layout, no paint outside the initial rasterization.
 *   – `transition: transform 500ms cubic-bezier(0.22, 1, 0.36, 1)` handles
 *     the tween. Tweens are cheaper and less jitter-prone than springs on
 *     slow devices.
 *   – Cadence is 2600ms (was 1300ms) — 1.3s was too fast for the eye to
 *     track a card before the next tick.
 *   – Wrap-around is snap-back (transition disabled for one frame) at the
 *     end of the buffered list, invisible because we duplicated the first
 *     4 cards.
 *   – IntersectionObserver pauses the interval when off-screen so it stops
 *     burning CPU on scroll-away and tab-blur.
 */

interface TickerJob {
  id: string;
  title: string;
  company: string;
  location: string;
  salary: string;
  domain: string;
  color: string;
}

const POOL: TickerJob[] = [
  { id: 'j1',  title: 'Head of Marketing (EMEA)',      company: 'Doctolib',    location: 'Paris · Hybride',    salary: '€90-115k',  domain: 'Marketing',   color: '#FF375F' },
  { id: 'j2',  title: 'Senior Product Designer',        company: 'Notion',      location: 'EU Remote',           salary: '€78k',       domain: 'Design',      color: '#00A2B8' },
  { id: 'j3',  title: 'Data Engineer',                   company: 'Databricks',  location: 'Amsterdam · Sponsor', salary: '€95-120k',   domain: 'Data',        color: '#1A88FF' },
  { id: 'j4',  title: 'Site Reliability Engineer',       company: 'GitLab',      location: 'Worldwide Remote',    salary: '$120-160k',  domain: 'Ingénierie', color: '#16C47F' },
  { id: 'j5',  title: 'Growth Manager (B2B SaaS)',       company: 'Qonto',       location: 'Paris · Remote',       salary: '€65-85k',    domain: 'Growth',      color: '#FF8A00' },
  { id: 'j6',  title: 'Customer Success Manager',        company: 'Alan',        location: 'EMEA Remote',          salary: '€55-70k',    domain: 'Client',      color: '#B11C46' },
  { id: 'j7',  title: 'People Ops Lead',                  company: 'Ramp',        location: 'Remote · Sponsor',     salary: '$130-160k',  domain: 'People',      color: '#0057B8' },
  { id: 'j8',  title: 'Product Marketing Manager',       company: 'Elastic',     location: 'Worldwide',            salary: '€80-100k',   domain: 'Marketing',   color: '#FF375F' },
  { id: 'j9',  title: 'Machine Learning Engineer',       company: 'Stripe',      location: 'Berlin · Sponsor',     salary: '€110-145k',  domain: 'IA/ML',       color: '#7A3EF0' },
  { id: 'j10', title: 'Content Strategist (Français)',   company: 'Pennylane',   location: 'Paris · Hybride',     salary: '€55-70k',    domain: 'Contenu',     color: '#0B8155' },
  { id: 'j11', title: 'Senior Sales Executive',           company: 'Datadog',     location: 'Amsterdam · Sponsor',  salary: 'OTE €140k+', domain: 'Ventes',      color: '#A85D00' },
  { id: 'j12', title: 'Backend Engineer (Go)',            company: 'Cloudflare',  location: 'Lisbon · Remote',      salary: '€90-120k',   domain: 'Ingénierie', color: '#16C47F' },
];

const VISIBLE = 4;
const TICK_MS = 2600;
const CARD_H = 76;   // rendered card height incl. margin
const GAP    = 12;   // gap-3 between cards
const STEP   = CARD_H + GAP;
const TRANSITION_MS = 520;

// Buffer strategy: put all POOL cards + the first VISIBLE cards again at the
// tail. When `index` reaches POOL.length, we're showing the duplicate copy of
// [0..VISIBLE-1] — snap back to index 0 with transitions disabled so the
// user sees no jump.
const STRIP = [...POOL, ...POOL.slice(0, VISIBLE)];

export function JobsTicker() {
  return <AnimatedTicker />;
}

function AnimatedTicker() {
  const containerRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [transitionOn, setTransitionOn] = useState(true);
  const [paused, setPaused] = useState(false);
  const inViewRef = useRef(true);

  // Advance the strip on a fixed interval. Timer only runs while in-view AND
  // not paused (hover) — inView is tracked via IO below.
  useEffect(() => {
    if (paused) return;
    let cancelled = false;
    const id = window.setInterval(() => {
      if (cancelled || !inViewRef.current) return;
      setIndex((i) => i + 1);
    }, TICK_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [paused]);

  // When we hit the buffered duplicate, snap back to 0 with transitions
  // temporarily disabled so the reset is invisible.
  useEffect(() => {
    if (index < POOL.length) return;
    const t = window.setTimeout(() => {
      setTransitionOn(false);
      setIndex(0);
      // Re-enable the transition on the next frame — otherwise React batches
      // the two state updates and the snap is animated too.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setTransitionOn(true));
      });
    }, TRANSITION_MS);
    return () => window.clearTimeout(t);
  }, [index]);

  // Pause the timer when the ticker isn't in view (scroll-away, tab-blur).
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        inViewRef.current = entry?.isIntersecting ?? false;
      },
      { threshold: 0.1 },
    );
    io.observe(el);
    const onVis = () => {
      inViewRef.current = document.visibilityState === 'visible' && inViewRef.current;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  const height = VISIBLE * CARD_H + (VISIBLE - 1) * GAP;
  const offset = index * STEP;

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden"
      style={{ height }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <ol
        className="absolute inset-x-0 top-0 flex flex-col gap-3"
        style={{
          transform: `translate3d(0, -${offset}px, 0)`,
          transition: transitionOn ? `transform ${TRANSITION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)` : 'none',
          willChange: 'transform',
        }}
      >
        {STRIP.map((job, i) => (
          <li key={`${job.id}-${i}`} style={{ height: CARD_H }}>
            <JobCard job={job} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function JobCard({ job }: { job: TickerJob }) {
  return (
    <Link
      href="/signup"
      className="group flex h-full items-center gap-3 rounded-2xl bg-surface-elevated p-4 ring-1 ring-black/[0.06] dark:ring-white/[0.08] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_-12px_rgba(0,0,0,0.12)] hover:ring-black/[0.14] dark:hover:ring-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:gap-5 sm:p-5"
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: job.color }}
      />
      <span
        className="hidden shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] sm:inline sm:min-w-[92px]"
        style={{ color: job.color }}
      >
        {job.domain}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2 sm:gap-3">
          <h3
            className="truncate font-semibold text-text"
            style={{
              fontSize: 'clamp(0.9375rem, 1.2vw, 1rem)',
              lineHeight: 1.3,
              letterSpacing: '-0.01em',
            }}
          >
            {job.title}
          </h3>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-text-tertiary sm:mt-0.5 sm:text-[12px]">
          <span className="font-medium text-text-secondary">{job.company}</span>
          <span aria-hidden="true" className="text-text-tertiary/60">·</span>
          <span className="inline-flex items-center gap-1">
            <MapPin aria-hidden="true" className="h-3 w-3" />
            {job.location}
          </span>
        </div>
      </div>
      <span
        className="hidden shrink-0 text-[13px] font-semibold tabular-nums sm:inline"
        style={{ color: job.color }}
      >
        {job.salary}
      </span>
      <ArrowUpRight
        aria-hidden="true"
        className="h-4 w-4 shrink-0 text-text-tertiary transition-all group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-text"
      />
    </Link>
  );
}

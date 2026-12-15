'use client';

import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { loadFont as loadBricolage } from '@remotion/google-fonts/BricolageGrotesque';

// Loaded at module init so both fonts are registered before Remotion renders
// the first frame. UI/body copy runs on Inter; the section title runs on
// Bricolage Grotesque for display contrast.
const { fontFamily: INTER_FF } = loadInter('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['latin', 'latin-ext'],
});
const { fontFamily: BRICOLAGE_FF } = loadBricolage('normal', {
  weights: ['600', '700'],
  subsets: ['latin', 'latin-ext'],
});

const BODY_FONT = `${INTER_FF}, -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif`;
const DISPLAY_FONT = `${BRICOLAGE_FF}, ${INTER_FF}, -apple-system, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif`;

/*
 * AccessComposition — tightened closing video.
 *
 * The previous version had a lot of dead space and content too small to read
 * inside a container that's smaller than the hero. This version:
 *   - reduces vertical padding across all scenes
 *   - upsizes labels + type by ~30-40%
 *   - drops from 5 → 3 job cards (denser, larger cards)
 *   - centered layout throughout so every breakpoint reads well
 *
 * Story (6s / 180f @ 30fps):
 *   0-45   · signup card (email + button + 0 DA badge)
 *   45-160 · welcome + 3 job cards drop in
 *   160-180· "Nouvelle offre dans 4h 12min" countdown holds
 *
 * Composition is 1200×1200 (1:1). Content stays inside a center safe zone so
 * it reads at any container aspect (4:5 mobile through 16:9 desktop).
 */

export const ACCESS_FPS = 30;
export const ACCESS_DURATION = 180;

const EASE = Easing.bezier(0.16, 1, 0.3, 1);

const JOBS: Array<{ title: string; company: string; c: string; salary: string }> = [
  { title: 'Backend Engineer',      company: 'GitLab · Worldwide',   c: '#1A88FF', salary: '€82k · Remote' },
  { title: 'Développeur Fullstack', company: 'Doctolib · Paris',     c: '#FF375F', salary: 'CDI · Sponsor' },
  { title: 'ML Engineer',           company: 'Stripe · Berlin',      c: '#FF8A00', salary: 'Visa · $130k' },
];

export function AccessComposition() {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();

  return (
    <AbsoluteFill
      style={{
        backgroundColor: '#F5F5F7',
        fontFamily: BODY_FONT,
        color: '#161618',
      }}
    >
      {/* Ambient wash */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(60% 40% at 50% 20%, rgba(26,136,255,0.12), transparent 65%), radial-gradient(60% 40% at 50% 90%, rgba(22,196,127,0.10), transparent 70%)',
        }}
      />

      <SignupCard frame={frame} width={width} height={height} />
      <JobList    frame={frame} width={width} height={height} />
      <CountdownChip frame={frame} width={width} height={height} />
    </AbsoluteFill>
  );
}

// ─── scene 1 · signup card ──────────────────────────────────────────────────

function SignupCard({ frame, width, height }: { frame: number; width: number; height: number }) {
  const enter = interpolate(frame, [0, 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE });
  const exit  = interpolate(frame, [55, 78], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const scale = interpolate(frame, [55, 78], [1, 0.92], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const op = enter * exit;
  if (op <= 0.01) return null;

  // Tight card: 78% width × ~50% height, centered
  const cardW = Math.min(width * 0.82, 900);
  const cardH = Math.min(height * 0.6, 620);

  const email = 'ferhat@jobmarket.dz';
  const typedLen = Math.floor(interpolate(frame, [8, 30], [0, email.length], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  }));
  const typed = email.slice(0, typedLen);
  const caretVisible = Math.floor((frame / 8) % 2) === 0 && frame < 44;

  const btnScale = interpolate(frame, [36, 40, 46], [1, 0.94, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE,
  });
  const checkOp = interpolate(frame, [48, 60], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });

  // Scale everything by a viewport factor so type is huge on any composition size
  const s = Math.min(width, height) / 1000; // reference factor at 1000×1000
  const px = (n: number) => Math.round(n * s);

  return (
    <div
      style={{
        position: 'absolute',
        top: (height - cardH) / 2,
        left: (width - cardW) / 2,
        width: cardW,
        height: cardH,
        opacity: op,
        transform: `scale(${scale})`,
        borderRadius: px(32),
        background: '#ffffff',
        padding: `${px(36)}px ${px(40)}px`,
        boxShadow: '0 24px 60px -24px rgba(0,0,0,0.24), 0 1px 2px rgba(0,0,0,0.04)',
        display: 'flex',
        flexDirection: 'column',
        gap: px(20),
      }}
    >
      <div style={{ fontSize: px(16), letterSpacing: '0.18em', textTransform: 'uppercase', color: '#86868E', fontWeight: 700 }}>
        Créer un compte · 30 secondes
      </div>

      <div>
        <div style={{ fontSize: px(16), fontWeight: 600, color: '#606068' }}>Email</div>
        <div
          style={{
            marginTop: px(8),
            height: px(72),
            padding: `0 ${px(22)}px`,
            borderRadius: px(18),
            background: '#F4F4F7',
            border: `1px solid #E4E4E9`,
            display: 'flex',
            alignItems: 'center',
            fontSize: px(26),
            fontWeight: 500,
            color: typed ? '#161618' : '#86868E',
            letterSpacing: '-0.01em',
          }}
        >
          <span>{typed || 'votre@email.com'}</span>
          {caretVisible ? (
            <span style={{ display: 'inline-block', width: 3, height: px(32), background: '#1A88FF', marginLeft: 3 }} />
          ) : null}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: px(14), marginTop: 'auto' }}>
        <button
          type="button"
          style={{
            flex: 1,
            height: px(72),
            borderRadius: px(18),
            background: '#1A88FF',
            color: '#ffffff',
            fontSize: px(22),
            fontWeight: 700,
            letterSpacing: '-0.01em',
            border: 'none',
            transform: `scale(${btnScale})`,
            boxShadow: `0 ${px(8)}px ${px(24)}px rgba(26,136,255,0.4)`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(10),
          }}
        >
          {checkOp > 0.3 ? (
            <>
              <CheckCircle color="#ffffff" size={px(24)} />
              Compte créé
            </>
          ) : (
            <>
              S&apos;inscrire
              <Arrow size={px(22)} />
            </>
          )}
        </button>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: px(8),
            height: px(48),
            padding: `0 ${px(18)}px`,
            borderRadius: 999,
            background: '#E6FAF1',
            color: '#0B8155',
            fontSize: px(16),
            fontWeight: 700,
            letterSpacing: '-0.005em',
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ width: px(8), height: px(8), borderRadius: 999, background: '#16C47F' }} />
          0 DA
        </span>
      </div>
    </div>
  );
}

// ─── scene 2 · job list ─────────────────────────────────────────────────────

function JobList({ frame, width, height }: { frame: number; width: number; height: number }) {
  const enter = interpolate(frame, [58, 78], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: EASE });
  if (enter <= 0.01) return null;

  const s = Math.min(width, height) / 1000;
  const px = (n: number) => Math.round(n * s);

  const listW = Math.min(width * 0.86, 940);
  const listX = (width - listW) / 2;

  // Header
  const headerOp = interpolate(frame, [62, 82], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const listTop = height * 0.14;

  return (
    <div style={{ position: 'absolute', top: listTop, left: listX, width: listW, opacity: enter }}>
      <div style={{ opacity: headerOp, marginBottom: px(20) }}>
        <div style={{ fontSize: px(14), letterSpacing: '0.18em', textTransform: 'uppercase', color: '#86868E', fontWeight: 700 }}>
          Vos premières fiches
        </div>
        <div
          style={{
            marginTop: px(6),
            fontFamily: DISPLAY_FONT,
            fontSize: px(38),
            fontWeight: 700,
            letterSpacing: '-0.035em',
            lineHeight: 1.02,
            color: '#161618',
          }}
        >
          3 offres alignées avec vous.
        </div>
      </div>

      {JOBS.map((job, i) => {
        const born = 78 + i * 12;
        const cardEnter = interpolate(frame, [born, born + 22], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: EASE,
        });
        const cardY = interpolate(frame, [born, born + 22], [30, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: EASE,
        });
        return (
          <div
            key={job.title}
            style={{
              marginBottom: px(12),
              padding: `${px(20)}px ${px(26)}px`,
              borderRadius: px(20),
              background: '#ffffff',
              border: `1px solid ${job.c}22`,
              boxShadow: `0 ${px(6)}px ${px(18)}px ${job.c}18`,
              display: 'flex',
              alignItems: 'center',
              gap: px(18),
              opacity: cardEnter,
              transform: `translateY(${cardY}px)`,
            }}
          >
            <span style={{ width: px(14), height: px(14), borderRadius: 999, background: job.c, flexShrink: 0 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: px(24), fontWeight: 700, color: '#161618', letterSpacing: '-0.02em', lineHeight: 1.15 }}>
                {job.title}
              </div>
              <div style={{ fontSize: px(16), color: '#606068', marginTop: px(4) }}>
                {job.company}{' '}
                <span style={{ color: job.c, fontWeight: 600 }}>· {job.salary}</span>
              </div>
            </div>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: px(8),
                height: px(48),
                padding: `0 ${px(20)}px`,
                borderRadius: 999,
                background: job.c,
                color: '#ffffff',
                fontSize: px(16),
                fontWeight: 700,
                letterSpacing: '-0.005em',
                boxShadow: `0 ${px(6)}px ${px(16)}px ${job.c}55`,
                whiteSpace: 'nowrap',
              }}
            >
              Postuler
              <Arrow size={px(18)} />
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ─── countdown chip ─────────────────────────────────────────────────────────

function CountdownChip({ frame, width, height }: { frame: number; width: number; height: number }) {
  const op = interpolate(frame, [155, 172], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (op <= 0.01) return null;
  const s = Math.min(width, height) / 1000;
  const px = (n: number) => Math.round(n * s);
  return (
    <div
      style={{
        position: 'absolute',
        bottom: px(28),
        left: 0,
        right: 0,
        display: 'flex',
        justifyContent: 'center',
        opacity: op,
      }}
    >
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: px(12),
          padding: `${px(14)}px ${px(24)}px`,
          borderRadius: 999,
          background: '#ffffff',
          border: '1px solid rgba(0,0,0,0.06)',
          boxShadow: `0 ${px(8)}px ${px(22)}px rgba(0,0,0,0.08)`,
          fontSize: px(18),
          fontWeight: 700,
          color: '#161618',
          letterSpacing: '-0.005em',
        }}
      >
        <span style={{ width: px(10), height: px(10), borderRadius: 999, background: '#1A88FF' }} />
        Nouvelle offre dans <span style={{ color: '#1A88FF' }}>4h 12min</span>
      </span>
    </div>
  );
}

// ─── icons ──────────────────────────────────────────────────────────────────

function Arrow({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <path d="M4 10h12M12 5l5 5-5 5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckCircle({ color, size = 22 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none">
      <circle cx="10" cy="10" r="9" fill={color} fillOpacity={0.15} stroke={color} strokeWidth="1.75" />
      <path d="M6 10l3 3 5-6" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

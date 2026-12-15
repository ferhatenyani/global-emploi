'use client';

import type { CSSProperties } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { loadFont as loadInter } from '@remotion/google-fonts/Inter';
import { loadFont as loadBricolage } from '@remotion/google-fonts/BricolageGrotesque';

// Loaded at module init so the fonts are registered before Remotion asks any
// composition for a frame. `@remotion/google-fonts` fetches the WOFF2 files
// via CSS @font-face and returns the exact family name to use.
const { fontFamily: INTER_FF } = loadInter('normal', {
  weights: ['400', '500', '600', '700'],
  subsets: ['latin', 'latin-ext'],
});
const { fontFamily: BRICOLAGE_FF } = loadBricolage('normal', {
  weights: ['500', '600', '700'],
  subsets: ['latin', 'latin-ext'],
});

/*
 * RythmeComposition — hero video: "The Glass Portal".
 *
 * 15 seconds / 450f @ 30fps. Loop crossfades the ending back to the first
 * frame's color (mesh off + solid #FAFAFC) so the wrap is invisible.
 *
 *   Beat 0 · 0-15    · Card + headline reveal (scale 0.99→1, opacity 0→1)
 *   Beat 1 · 5-52    · Default state — globe/search icon slowly floats
 *   Beat 2 · 38-75   · Filter engages — cursor clicks input, chips snap in
 *   Beat 3 · 75-120  · Aggregation — minimalist loading bar sweeps once
 *   Beat 4 · 120-180 · Results — 3 job rows fade-slide in sequentially
 *   Beat 5 · 175-255 · Deep dive — top row expands into full job detail
 *   Beat 6 · 258-315 · Intent — cursor travels + clicks Postuler; card glows
 *   Beat 7 · 315-450 · Conclusion — logo enters on light bg, background
 *                      crossfades to ink dark for a long brand hold, then
 *                      crossfades smoothly back to the first-frame color
 *                      before wrapping. Text colour interpolates between
 *                      dark/light so contrast survives the bg swap.
 *
 * Aesthetic: Vercel-grade glassmorphism on a slowly warping mesh gradient of
 * off-white (#FAFAFC), muted blue (#1A88FF), and soft cyan (#00A2B8). All
 * critical content sits inside the 900×900 center-safe zone at 1:1 and
 * scales with useVideoConfig() so it works at 4:5 mobile, 1:1 tablet, and
 * 16:9 desktop (the three breakpoints hero-scene.tsx passes).
 */

export const RYTHME_FPS = 30;
export const RYTHME_DURATION = 450;

// ── easings ────────────────────────────────────────────────────────────────
const EASE = Easing.bezier(0.16, 1, 0.3, 1);
const EASE_OUT_QUAD = Easing.bezier(0.25, 0.46, 0.45, 0.94);
const EASE_OUT_EXPO = Easing.bezier(0.19, 1, 0.22, 1);
const EASE_OUT_BACK = Easing.bezier(0.34, 1.56, 0.64, 1);
const EASE_INOUT_CUBIC = Easing.bezier(0.65, 0, 0.35, 1);
const ELASTIC = Easing.bezier(0.68, -0.55, 0.27, 1.55);

// ── palette ────────────────────────────────────────────────────────────────
const C = {
  ink: '#0F0F14',
  inkSoft: '#6A6A72',
  inkFaint: '#B7B7BE',
  bg: '#FAFAFC',
  blue: '#1A88FF',
  cyan: '#00A2B8',
  green: '#16C47F',
  rose: '#FF375F',
  hairline: 'rgba(15, 15, 20, 0.06)',
  glass: 'rgba(255, 255, 255, 0.55)',
  glassBorder: 'rgba(255, 255, 255, 0.72)',
  glassInner: 'rgba(255, 255, 255, 0.35)',
  inputSurface: 'rgba(255, 255, 255, 0.7)',
};

// Product/UI type inside the glass card runs on Inter; the brand-hold logo
// mark + tagline in the closing beat runs on Bricolage Grotesque for display
// contrast. Both are loaded above via @remotion/google-fonts.
const FONT = `${INTER_FF}, -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif`;
const DISPLAY_FONT = `${BRICOLAGE_FF}, ${INTER_FF}, -apple-system, "SF Pro Display", "Segoe UI", Roboto, system-ui, sans-serif`;

// Conclusion palette — deep ink for the brand hold. Chosen so the transition
// from light bg → dark bg reads as an intentional beat, not a black cut.
const DARK_BG = '#0F0F14';
const DARK_TEXT_RGB = [15, 15, 20] as const;      // C.ink
const LIGHT_TEXT_RGB = [255, 255, 255] as const;
const DARK_SUBTLE_RGB = [106, 106, 114] as const;  // C.inkSoft
const LIGHT_SUBTLE_RGB = [200, 200, 210] as const;

function mixRgb(
  t: number,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): string {
  const r = Math.round(interpolate(t, [0, 1], [a[0], b[0]]));
  const g = Math.round(interpolate(t, [0, 1], [a[1], b[1]]));
  const bl = Math.round(interpolate(t, [0, 1], [a[2], b[2]]));
  return `rgb(${r}, ${g}, ${bl})`;
}

// ── types ──────────────────────────────────────────────────────────────────
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface CardRect extends Rect {
  cx: number;
  cy: number;
}
interface Layout {
  card: CardRect;
  pad: number;
  headline: Rect & { fs: number };
  input: Rect;
  content: Rect;
  detailPad: number;
  bodyFS: number;
  btnCenter: { x: number; y: number };
  btnHalf: { w: number; h: number };
}

// ── layout ─────────────────────────────────────────────────────────────────
function makeLayout(width: number, height: number): Layout {
  const cardW = Math.min(width * 0.8, 780);
  const cardH = Math.min(height * 0.78, 820);
  const cardX = (width - cardW) / 2;
  const cardY = (height - cardH) / 2;
  const card: CardRect = {
    x: cardX,
    y: cardY,
    w: cardW,
    h: cardH,
    cx: cardX + cardW / 2,
    cy: cardY + cardH / 2,
  };

  const pad = Math.min(cardW * 0.055, 36);
  const headlineFS = Math.min(cardW * 0.058, 40);
  const headlineY = cardY + pad;
  const headlineH = headlineFS * 2.35;
  const headline = {
    x: cardX + pad,
    y: headlineY,
    w: cardW - pad * 2,
    h: headlineH,
    fs: headlineFS,
  };

  const inputY = headlineY + headlineH + Math.min(cardH * 0.028, 18);
  const inputH = Math.min(cardH * 0.11, 64);
  const input = { x: cardX + pad, y: inputY, w: cardW - pad * 2, h: inputH };

  const contentY = inputY + inputH + Math.min(cardH * 0.035, 22);
  const contentH = Math.max(0, cardY + cardH - contentY - pad);
  const content = { x: cardX + pad, y: contentY, w: cardW - pad * 2, h: contentH };

  // Precompute Postuler button geometry so the cursor targets the exact
  // pixel the JobDetail renders the button at.
  const detailPad = Math.min(content.w * 0.045, 24);
  const bodyFS = Math.min(content.w * 0.032, 18);
  const btnH = bodyFS + detailPad;
  const btnW = bodyFS * 6.4;
  const btnCenter = {
    x: content.x + content.w - detailPad - btnW / 2,
    y: content.y + content.h - detailPad - btnH / 2,
  };

  return {
    card,
    pad,
    headline,
    input,
    content,
    detailPad,
    bodyFS,
    btnCenter,
    btnHalf: { w: btnW / 2, h: btnH / 2 },
  };
}

// ── main composition ───────────────────────────────────────────────────────
export function RythmeComposition() {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const L = makeLayout(width, height);

  return (
    <AbsoluteFill
      style={{
        backgroundColor: C.bg,
        color: C.ink,
        fontFamily: FONT,
        overflow: 'hidden',
      }}
    >
      <MeshGradient frame={frame} />
      <GlassCard frame={frame} L={L} />
      <CardHighlight frame={frame} L={L} />
      <InputCursor frame={frame} L={L} />
      <ButtonCursor frame={frame} L={L} />
      <DarkBackground frame={frame} />
      <ExitScreen frame={frame} width={width} height={height} />
    </AbsoluteFill>
  );
}

// ── mesh gradient (barely-perceptible warp) ────────────────────────────────
function MeshGradient({ frame }: { frame: number }) {
  // Freeze the warp once the conclusion starts — from here on the mesh only
  // fades out so the loop-wrap can match the flat first-frame color.
  const t = Math.min(frame, 314) * 0.007;

  const x1 = 28 + Math.sin(t) * 10;
  const y1 = 30 + Math.cos(t * 0.85) * 9;
  const x2 = 72 + Math.cos(t * 1.05) * 11;
  const y2 = 62 + Math.sin(t * 1.2) * 10;
  const x3 = 50 + Math.sin(t * 0.55 + 1.2) * 14;
  const y3 = 82 + Math.cos(t * 0.92) * 7;

  // Opacity envelope: fade in on entry (matches the card entry crossfade),
  // fade out synchronously with the DarkBackground rising. Both ends land
  // at 0, so frame 449 and frame 0 render as the same solid #FAFAFC.
  const op = interpolate(frame, [0, 22, 355, 382], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE,
  });
  if (op <= 0.005) return null;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: op,
        background:
          `radial-gradient(58% 48% at ${x1}% ${y1}%, rgba(26,136,255,0.18), transparent 62%),` +
          `radial-gradient(52% 42% at ${x2}% ${y2}%, rgba(0,162,184,0.15), transparent 70%),` +
          `radial-gradient(70% 60% at ${x3}% ${y3}%, rgba(22,196,127,0.08), transparent 68%)`,
      }}
    />
  );
}

// ── conclusion background ──────────────────────────────────────────────────
// A deep ink overlay that crossfades in over the mesh + card, holds long
// enough to sell the brand pause, then crossfades back out — landing on the
// same solid #FAFAFC the composition starts with. No hard cut anywhere, so
// the wrap from frame 449 → 0 is continuous.
function DarkBackground({ frame }: { frame: number }) {
  const op = interpolate(frame, [356, 384, 424, 448], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_INOUT_CUBIC,
  });
  if (op <= 0.005) return null;
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: DARK_BG,
        opacity: op,
      }}
    />
  );
}

// ── the glass card + everything inside it ─────────────────────────────────
function GlassCard({ frame, L }: { frame: number; L: Layout }) {
  const enterOp = interpolate(frame, [2, 16], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE,
  });
  const enterScale = interpolate(frame, [2, 16], [0.99, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE,
  });
  const exitOp = interpolate(frame, [316, 328], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_INOUT_CUBIC,
  });
  const op = enterOp * exitOp;
  if (op <= 0.01) return null;

  const r = Math.min(L.card.w * 0.045, 30);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        opacity: op,
        transform: `scale(${enterScale})`,
        transformOrigin: 'center',
      }}
    >
      {/* Glass surface — the old backdrop-filter: blur(28px) saturate(140%)
          was the single biggest per-frame cost during render. Replaced with
          a solid white tint + a soft gradient wash. Reads as glass because
          the mesh gradient sits BEHIND the card and its colours bleed through
          the (still-translucent) fill. Renders ~4× faster in Remotion and
          — the reason this file was ever authored around it — plays back at
          full frame rate in Remotion Studio preview too. */}
      <div
        style={{
          position: 'absolute',
          top: L.card.y,
          left: L.card.x,
          width: L.card.w,
          height: L.card.h,
          borderRadius: r,
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.72) 100%)',
          border: `1px solid ${C.glassBorder}`,
          boxShadow:
            '0 30px 60px -25px rgba(15, 20, 40, 0.18),' +
            '0 10px 24px -16px rgba(15, 20, 40, 0.10),' +
            'inset 0 1px 0 rgba(255, 255, 255, 0.85),' +
            'inset 0 0 0 1px rgba(255, 255, 255, 0.06)',
        }}
      />
      {/* Subtle inner highlight arc for depth */}
      <div
        style={{
          position: 'absolute',
          top: L.card.y,
          left: L.card.x,
          width: L.card.w,
          height: L.card.h * 0.5,
          borderTopLeftRadius: r,
          borderTopRightRadius: r,
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.35) 0%, transparent 100%)',
          pointerEvents: 'none',
        }}
      />

      <Headline rect={L.headline} />
      <SearchInput frame={frame} rect={L.input} />

      {/* Content stage — cycles through empty / loading / list / detail */}
      <EmptyState frame={frame} rect={L.content} />
      <LoadingBar frame={frame} rect={L.content} />
      <ResultsList frame={frame} rect={L.content} />
      <JobDetail frame={frame} L={L} />
    </div>
  );
}

function Headline({ rect }: { rect: Rect & { fs: number } }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: rect.y,
        left: rect.x,
        width: rect.w,
        fontSize: rect.fs,
        fontWeight: 500,
        lineHeight: 1.1,
        letterSpacing: '-0.03em',
        color: C.ink,
      }}
    >
      Le marché mondial du travail, simplifié.
    </div>
  );
}

// ── search input ───────────────────────────────────────────────────────────
function SearchInput({ frame, rect }: { frame: number; rect: Rect }) {
  const { x, y, w, h } = rect;

  // Focus-ring pulse on click
  const focusRingOp = interpolate(frame, [50, 58, 72], [0, 1, 0.15], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Placeholder fades out cleanly
  const placeholderOp = interpolate(frame, [54, 62], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  // Blinking typing caret
  const caretBlink = frame < 55 && Math.floor(frame / 14) % 2 === 0 ? 1 : 0;

  // Chips snap in with elastic overshoot
  const chipsIn = interpolate(frame, [60, 76], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: ELASTIC,
  });

  const inputR = Math.min(h * 0.36, 18);
  const iconSize = Math.min(h * 0.42, 24);
  const contentFS = Math.min(h * 0.36, 20);
  const padX = Math.min(h * 0.34, 22);
  const contentLeft = padX + iconSize + 14;

  return (
    <div style={{ position: 'absolute', top: y, left: x, width: w, height: h }}>
      {/* Focus ring */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: inputR,
          boxShadow: `0 0 0 3px ${C.blue}55, 0 0 30px 4px ${C.blue}55`,
          opacity: focusRingOp,
          pointerEvents: 'none',
        }}
      />

      {/* Input surface */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: inputR,
          background: C.inputSurface,
          border: '1px solid rgba(15, 20, 40, 0.08)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.6)',
        }}
      >
        {/* icon */}
        <div
          style={{
            position: 'absolute',
            top: (h - iconSize) / 2,
            left: padX,
            width: iconSize,
            height: iconSize,
          }}
        >
          <SearchIcon size={iconSize} color={C.inkSoft} />
        </div>

        {/* content column */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: contentLeft,
            right: padX,
            height: h,
          }}
        >
          {/* placeholder + caret */}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: 0,
              transform: 'translateY(-50%)',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              opacity: placeholderOp,
              fontSize: contentFS,
              fontWeight: 400,
              color: C.inkSoft,
              letterSpacing: '-0.005em',
            }}
          >
            <span>Rechercher un rôle…</span>
            <span
              style={{
                display: 'inline-block',
                width: 2,
                height: contentFS * 1.05,
                background: C.blue,
                opacity: caretBlink,
                transform: 'translateY(1px)',
              }}
            />
          </div>

          {/* chips */}
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: 0,
              transform: 'translateY(-50%)',
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <SearchChip
              label="Remote"
              color={C.green}
              enter={chipsIn}
              delay={0}
              fs={contentFS * 0.85}
              h={h * 0.6}
            />
            <SearchChip
              label="Visa Sponsorisé"
              color={C.rose}
              enter={chipsIn}
              delay={0.28}
              fs={contentFS * 0.85}
              h={h * 0.6}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function SearchChip({
  label,
  color,
  enter,
  delay,
  fs,
  h,
}: {
  label: string;
  color: string;
  enter: number;
  delay: number;
  fs: number;
  h: number;
}) {
  const local = Math.max(0, Math.min(1, (enter - delay) / Math.max(0.001, 1 - delay)));
  const scale = interpolate(local, [0, 1], [0.55, 1]);
  return (
    <div
      style={{
        opacity: local,
        transform: `scale(${scale})`,
        transformOrigin: 'left center',
        padding: `0 ${Math.max(fs * 0.72, 12)}px`,
        height: h,
        borderRadius: 999,
        background: `${color}1F`,
        color,
        border: `1px solid ${color}66`,
        fontSize: fs,
        fontWeight: 600,
        letterSpacing: '-0.005em',
        display: 'inline-flex',
        alignItems: 'center',
        boxShadow: `0 4px 12px -6px ${color}88`,
      }}
    >
      {label}
    </div>
  );
}

// ── empty state (globe) ────────────────────────────────────────────────────
function EmptyState({ frame, rect }: { frame: number; rect: Rect }) {
  const enterOp = interpolate(frame, [4, 22], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE,
  });
  const exitOp = interpolate(frame, [56, 70], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = enterOp * exitOp;
  if (op <= 0.01) return null;

  const float = Math.sin(frame * 0.08) * (rect.h * 0.012);
  const size = Math.min(rect.w * 0.28, rect.h * 0.5, 220);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h * 0.42;

  const labelFS = Math.min(rect.w * 0.028, 14);

  return (
    <div style={{ opacity: op }}>
      <div
        style={{
          position: 'absolute',
          top: cy - size / 2 + float,
          left: cx - size / 2,
          width: size,
          height: size,
        }}
      >
        <GlobeSearchIcon size={size} color={C.blue} />
      </div>
      <div
        style={{
          position: 'absolute',
          top: cy + size / 2 + float + 14,
          left: rect.x,
          width: rect.w,
          textAlign: 'center',
          fontSize: labelFS,
          fontWeight: 500,
          color: C.inkFaint,
          letterSpacing: '0.01em',
        }}
      >
        En attente d&apos;un critère
      </div>
    </div>
  );
}

// ── loading bar ────────────────────────────────────────────────────────────
function LoadingBar({ frame, rect }: { frame: number; rect: Rect }) {
  const enterOp = interpolate(frame, [76, 84], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const exitOp = interpolate(frame, [114, 122], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = enterOp * exitOp;
  if (op <= 0.01) return null;

  const progress = interpolate(frame, [82, 118], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_INOUT_CUBIC,
  });

  const barW = Math.min(rect.w * 0.72, 480);
  const barH = 4;
  const barX = rect.x + (rect.w - barW) / 2;
  const barY = rect.y + rect.h * 0.42;

  const labelFS = Math.min(rect.w * 0.028, 14);

  return (
    <div style={{ opacity: op }}>
      <div
        style={{
          position: 'absolute',
          top: barY,
          left: barX,
          width: barW,
          height: barH,
          borderRadius: 999,
          background: 'rgba(15, 20, 40, 0.06)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${progress * 100}%`,
            height: '100%',
            borderRadius: 999,
            background: `linear-gradient(90deg, ${C.blue} 0%, ${C.cyan} 100%)`,
            boxShadow: `0 0 22px ${C.blue}66`,
          }}
        />
      </div>
      <div
        style={{
          position: 'absolute',
          top: barY + barH + 16,
          left: rect.x,
          width: rect.w,
          textAlign: 'center',
          fontSize: labelFS,
          fontWeight: 500,
          color: C.inkSoft,
          letterSpacing: '-0.005em',
        }}
      >
        Agrégation de{' '}
        <span style={{ color: C.blue, fontWeight: 600 }}>6 sources</span>
        {' · '}
        <span style={{ color: C.blue, fontWeight: 600 }}>27 employeurs</span>
      </div>
    </div>
  );
}

// ── results list ───────────────────────────────────────────────────────────
interface JobRow {
  title: string;
  company: string;
  location: string;
  logoColor: string;
  logoText: string;
}

const ROWS: JobRow[] = [
  {
    title: 'Senior Product Designer',
    company: 'Figma',
    location: 'Remote (Europe)',
    logoColor: '#0ACF83',
    logoText: 'F',
  },
  {
    title: 'Engineering Manager',
    company: 'Stripe',
    location: 'Remote (Global)',
    logoColor: '#635BFF',
    logoText: 'S',
  },
  {
    title: 'Data Scientist',
    company: 'Notion',
    location: 'Remote (US)',
    logoColor: '#111111',
    logoText: 'N',
  },
];

function ResultsList({ frame, rect }: { frame: number; rect: Rect }) {
  const containerOp = interpolate(frame, [120, 135], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  if (containerOp <= 0.01) return null;

  const rowH = Math.min(rect.h * 0.28, 96);
  const gap = Math.min(rect.h * 0.028, 12);
  const totalH = rowH * 3 + gap * 2;
  const startY = rect.y + (rect.h - totalH) / 2;

  const bornAt = [125, 135, 145];
  // Row 1 dissolves as the detail view morphs in — 175-190
  // Rows 2 & 3 dissolve slightly earlier — 172-185
  const topDissolve = interpolate(frame, [175, 190], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const bottomDissolve = interpolate(frame, [172, 185], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });

  return (
    <div style={{ opacity: containerOp }}>
      {ROWS.map((row, i) => {
        const enterOp = interpolate(frame, [bornAt[i]!, bornAt[i]! + 16], [0, 1], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: EASE_OUT_QUAD,
        });
        const yLift = interpolate(frame, [bornAt[i]!, bornAt[i]! + 16], [14, 0], {
          extrapolateLeft: 'clamp',
          extrapolateRight: 'clamp',
          easing: EASE_OUT_QUAD,
        });
        const dissolve = i === 0 ? topDissolve : bottomDissolve;
        const op = enterOp * dissolve;
        if (op <= 0.01) return null;
        return (
          <ResultRow
            key={i}
            row={row}
            x={rect.x}
            y={startY + i * (rowH + gap) + yLift}
            w={rect.w}
            h={rowH}
            op={op}
          />
        );
      })}
    </div>
  );
}

function ResultRow({
  row,
  x,
  y,
  w,
  h,
  op,
}: {
  row: JobRow;
  x: number;
  y: number;
  w: number;
  h: number;
  op: number;
}) {
  const pad = Math.min(h * 0.22, 18);
  const logoSize = Math.min(h * 0.55, 44);
  const titleFS = Math.min(h * 0.28, 20);
  const metaFS = Math.min(h * 0.19, 14);
  const tagFS = Math.min(h * 0.19, 13);

  return (
    <div
      style={{
        position: 'absolute',
        top: y,
        left: x,
        width: w,
        height: h,
        opacity: op,
        padding: `0 ${pad}px`,
        display: 'flex',
        alignItems: 'center',
        gap: pad * 0.9,
        background: 'rgba(255, 255, 255, 0.45)',
        border: '1px solid rgba(15, 20, 40, 0.05)',
        borderRadius: Math.min(h * 0.22, 16),
      }}
    >
      <BrandMark size={logoSize} color={row.logoColor} letter={row.logoText} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: titleFS,
            fontWeight: 600,
            letterSpacing: '-0.02em',
            color: C.ink,
            lineHeight: 1.15,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {row.title}
        </div>
        <div
          style={{
            marginTop: 3,
            fontSize: metaFS,
            fontWeight: 500,
            color: C.inkSoft,
            letterSpacing: '-0.005em',
          }}
        >
          {row.company}
          {' · '}
          <span style={{ color: C.green, fontWeight: 600 }}>{row.location}</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
        <MiniTag label="Visa" color={C.rose} fs={tagFS} />
      </div>
    </div>
  );
}

function MiniTag({
  label,
  color,
  fs,
}: {
  label: string;
  color: string;
  fs: number;
}) {
  return (
    <div
      style={{
        padding: `${fs * 0.35}px ${fs * 0.75}px`,
        borderRadius: 999,
        background: `${color}1A`,
        color,
        border: `1px solid ${color}55`,
        fontSize: fs,
        fontWeight: 600,
        letterSpacing: '-0.005em',
      }}
    >
      {label}
    </div>
  );
}

// ── job detail (expanded Figma card) ───────────────────────────────────────
function JobDetail({ frame, L }: { frame: number; L: Layout }) {
  const morphT = interpolate(frame, [176, 202], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_OUT_BACK,
  });
  const exitOp = interpolate(frame, [314, 326], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = morphT * exitOp;
  if (op <= 0.01) return null;

  const { content, detailPad, bodyFS } = L;
  const titleFS = Math.min(content.w * 0.058, 30);
  const tagFS = Math.min(content.w * 0.028, 16);
  const logoSize = Math.min(content.w * 0.115, 56);

  const scale = interpolate(morphT, [0, 1], [0.6, 1]);

  return (
    <div
      style={{
        position: 'absolute',
        top: content.y,
        left: content.x,
        width: content.w,
        height: content.h,
        opacity: op,
        transform: `scale(${scale})`,
        transformOrigin: 'center top',
        padding: detailPad,
        display: 'flex',
        flexDirection: 'column',
        gap: detailPad * 0.55,
        background: 'rgba(255, 255, 255, 0.5)',
        border: '1px solid rgba(15, 20, 40, 0.06)',
        borderRadius: Math.min(content.w * 0.035, 22),
        boxShadow: '0 20px 40px -22px rgba(15, 20, 40, 0.16)',
      }}
    >
      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: detailPad * 0.55 }}>
        <BrandMark size={logoSize} color="#0ACF83" letter="F" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              fontSize: titleFS,
              fontWeight: 600,
              letterSpacing: '-0.028em',
              color: C.ink,
              lineHeight: 1.06,
            }}
          >
            Senior Product Designer
          </div>
          <div
            style={{
              marginTop: 4,
              fontSize: bodyFS,
              color: C.inkSoft,
              fontWeight: 500,
              letterSpacing: '-0.005em',
            }}
          >
            Figma
          </div>
        </div>
      </div>

      {/* Tags */}
      <div style={{ display: 'flex', gap: detailPad * 0.35, flexWrap: 'wrap' }}>
        <Tag label="Remote (Europe)" color={C.green} fs={tagFS} />
        <Tag label="Visa Sponsorisé" color={C.rose} fs={tagFS} />
      </div>

      {/* Description */}
      <div
        style={{
          fontSize: bodyFS * 0.9,
          color: C.inkSoft,
          letterSpacing: '-0.005em',
          lineHeight: 1.5,
        }}
      >
        Concevoir des expériences produit à impact global pour l&apos;éditeur
        d&apos;interfaces le plus utilisé au monde. Équipe distribuée, culture
        design-first, sponsoring de visa inclus.
      </div>

      {/* Postuler button */}
      <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'flex-end' }}>
        <PostulerButton frame={frame} L={L} />
      </div>
    </div>
  );
}

// ── postuler button (pulse + click depress) ────────────────────────────────
function PostulerButton({ frame, L }: { frame: number; L: Layout }) {
  const pulseOp = interpolate(frame, [220, 234, 250], [0, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const depress = interpolate(frame, [280, 284, 292], [0, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const scale = interpolate(depress, [0, 1], [1, 0.96]);
  const darken = depress * 18;
  const bg = `rgb(${Math.max(0, 22 - darken * 0.4)}, ${Math.max(0, 196 - darken)}, ${Math.max(0, 127 - darken * 0.6)})`;

  const pad = L.detailPad;
  const fs = L.bodyFS;

  return (
    <div style={{ position: 'relative' }}>
      {/* Soft glow pulse */}
      <div
        style={{
          position: 'absolute',
          inset: -8,
          borderRadius: 999,
          boxShadow: `0 0 0 3px ${C.green}44, 0 0 28px 4px ${C.green}88`,
          opacity: pulseOp,
          pointerEvents: 'none',
        }}
      />
      {/* Button */}
      <div
        style={{
          padding: `${pad * 0.5}px ${pad * 0.9}px`,
          borderRadius: 999,
          background: bg,
          color: '#FFFFFF',
          fontSize: fs,
          fontWeight: 600,
          letterSpacing: '-0.005em',
          boxShadow: `0 12px 24px -12px ${C.green}dd, inset 0 1px 0 rgba(255,255,255,0.3)`,
          display: 'inline-flex',
          alignItems: 'center',
          gap: pad * 0.35,
          transform: `scale(${scale})`,
          transformOrigin: 'center',
        }}
      >
        Postuler
        <ArrowIcon size={fs * 0.95} color="#FFFFFF" />
      </div>
    </div>
  );
}

// ── card highlight (post-click glow) ───────────────────────────────────────
function CardHighlight({ frame, L }: { frame: number; L: Layout }) {
  const op = interpolate(frame, [283, 292, 306], [0, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  if (op <= 0.01) return null;
  const r = Math.min(L.card.w * 0.045, 30);
  return (
    <div
      style={{
        position: 'absolute',
        top: L.card.y - 4,
        left: L.card.x - 4,
        width: L.card.w + 8,
        height: L.card.h + 8,
        borderRadius: r + 4,
        boxShadow: `0 0 0 2px ${C.green}55, 0 0 60px 12px ${C.green}55`,
        opacity: op,
        pointerEvents: 'none',
      }}
    />
  );
}

// ── cursors ────────────────────────────────────────────────────────────────
function InputCursor({ frame, L }: { frame: number; L: Layout }) {
  const START = 34;
  const ARRIVE = 54;
  const FADE_END = 68;
  if (frame < START || frame > FADE_END) return null;

  const opIn = interpolate(frame, [START, START + 4], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opOut = interpolate(frame, [ARRIVE + 6, FADE_END], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = opIn * opOut;

  const targetX = L.input.x + Math.min(L.input.h * 0.34, 22) + Math.min(L.input.h * 0.42, 24) / 2 + 20;
  const targetY = L.input.y + L.input.h / 2;

  const restX = L.card.x + L.card.w * 0.88;
  const restY = L.card.y + L.card.h * 0.88;

  const travelT = interpolate(frame, [START, ARRIVE], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_OUT_EXPO,
  });
  const cx = interpolate(travelT, [0, 1], [restX, targetX]);
  const cy = interpolate(travelT, [0, 1], [restY, targetY]);

  // Click ripple
  const clickT = interpolate(frame, [ARRIVE, ARRIVE + 10], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const rippleR = interpolate(clickT, [0, 1], [4, 30]);
  const rippleOp = interpolate(clickT, [0, 1], [0.9, 0]);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          top: targetY - rippleR,
          left: targetX - rippleR,
          width: rippleR * 2,
          height: rippleR * 2,
          borderRadius: '50%',
          border: `2px solid ${C.blue}`,
          opacity: rippleOp * op,
          pointerEvents: 'none',
        }}
      />
      <CursorDot x={cx} y={cy} op={op} color={C.blue} />
    </>
  );
}

function ButtonCursor({ frame, L }: { frame: number; L: Layout }) {
  const START = 256;
  const ARRIVE = 282;
  const FADE_END = 310;
  if (frame < START || frame > FADE_END) return null;

  const opIn = interpolate(frame, [START, START + 4], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const opOut = interpolate(frame, [298, FADE_END], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const op = opIn * opOut;

  const targetX = L.btnCenter.x;
  const targetY = L.btnCenter.y;

  const restX = L.card.x + L.card.w * 0.15;
  const restY = L.card.y + L.card.h * 0.88;

  const travelT = interpolate(frame, [START, ARRIVE], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_OUT_EXPO,
  });
  const cx = interpolate(travelT, [0, 1], [restX, targetX]);
  const cy = interpolate(travelT, [0, 1], [restY, targetY]);

  // Click ripple
  const clickT = interpolate(frame, [ARRIVE, ARRIVE + 14], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const rippleR = interpolate(clickT, [0, 1], [8, 52]);
  const rippleOp = interpolate(clickT, [0, 1], [0.9, 0]);

  return (
    <>
      <div
        style={{
          position: 'absolute',
          top: targetY - rippleR,
          left: targetX - rippleR,
          width: rippleR * 2,
          height: rippleR * 2,
          borderRadius: '50%',
          border: `2px solid ${C.green}`,
          opacity: rippleOp * op,
          pointerEvents: 'none',
        }}
      />
      <CursorDot x={cx} y={cy} op={op} color={C.blue} />
    </>
  );
}

function CursorDot({ x, y, op, color }: { x: number; y: number; op: number; color: string }) {
  const size = 22;
  return (
    <div
      style={{
        position: 'absolute',
        top: y - size / 2,
        left: x - size / 2,
        width: size,
        height: size,
        borderRadius: '50%',
        background: 'rgba(255, 255, 255, 0.95)',
        border: `2.5px solid ${color}`,
        boxShadow: `0 4px 14px ${color}66, inset 0 0 8px ${color}44`,
        opacity: op,
        pointerEvents: 'none',
      }}
    />
  );
}

// ── conclusion screen ──────────────────────────────────────────────────────
// Sits above DarkBackground in the layer stack. Fades in on the light bg,
// interpolates its own colours in lockstep with the dark bg rising, holds a
// full ~1.5s on the dark state, then fades to zero before the dark bg
// crossfades back to the first-frame color — leaving nothing but flat
// #FAFAFC to wrap into frame 0.
function ExitScreen({
  frame,
  width,
  height,
}: {
  frame: number;
  width: number;
  height: number;
}) {
  const enter = interpolate(frame, [322, 340], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_OUT_EXPO,
  });
  const exit = interpolate(frame, [428, 442], [1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_INOUT_CUBIC,
  });
  const op = enter * exit;
  if (op <= 0.01) return null;

  // Colour interpolation follows the DarkBackground envelope so contrast
  // stays legible across the whole light → dark → light arc.
  const darkT = interpolate(frame, [356, 384, 424, 448], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: EASE_INOUT_CUBIC,
  });
  const logoColor = mixRgb(darkT, DARK_TEXT_RGB, LIGHT_TEXT_RGB);
  const taglineColor = mixRgb(darkT, DARK_SUBTLE_RGB, LIGHT_SUBTLE_RGB);

  const logoFS = Math.min(width * 0.1, height * 0.18, 128);
  const taglineFS = Math.min(width * 0.028, height * 0.05, 28);

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: taglineFS * 0.75,
        opacity: op,
      }}
    >
      <div
        style={{
          fontFamily: DISPLAY_FONT,
          fontSize: logoFS,
          fontWeight: 700,
          letterSpacing: '-0.045em',
          color: logoColor,
          lineHeight: 1,
          display: 'inline-flex',
          alignItems: 'baseline',
        }}
      >
        <span>GlobalEmploi</span>
        <span style={{ color: C.blue, marginLeft: 2 }}>.</span>
      </div>
      <div
        style={{
          fontFamily: DISPLAY_FONT,
          fontSize: taglineFS,
          fontWeight: 500,
          color: taglineColor,
          letterSpacing: '-0.005em',
        }}
      >
        Votre chemin vers l&apos;international.
      </div>
    </div>
  );
}

// ── icons + shared pieces ──────────────────────────────────────────────────
function SearchIcon({ size, color }: { size: number; color: string }) {
  const s = Math.max(size * 0.09, 1.5);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="10.5" cy="10.5" r="6.5" stroke={color} strokeWidth={s} />
      <path d="M15 15 L20 20" stroke={color} strokeWidth={s} strokeLinecap="round" />
    </svg>
  );
}

function ArrowIcon({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <path
        d="M5 12 L19 12 M13 6 L19 12 L13 18"
        stroke={color}
        strokeWidth={2.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function GlobeSearchIcon({ size, color }: { size: number; color: string }) {
  const s = Math.max(size * 0.045, 1.8);
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      {/* Soft halo — brand blue at low opacity gives the glyph a bit of depth */}
      <circle cx="42" cy="42" r="36" fill={color} opacity="0.08" />
      <circle cx="42" cy="42" r="22" fill={color} opacity="0.10" />

      {/* Globe */}
      <circle cx="42" cy="42" r="26" stroke={color} strokeWidth={s} strokeLinecap="round" />
      {/* Latitude */}
      <line
        x1="16"
        y1="42"
        x2="68"
        y2="42"
        stroke={color}
        strokeWidth={s}
        strokeLinecap="round"
      />
      {/* Meridian */}
      <ellipse cx="42" cy="42" rx="12" ry="26" stroke={color} strokeWidth={s} fill="none" />

      {/* Magnifier handle */}
      <line
        x1="64"
        y1="64"
        x2="86"
        y2="86"
        stroke={color}
        strokeWidth={s * 1.5}
        strokeLinecap="round"
      />
    </svg>
  );
}

function Tag({ label, color, fs }: { label: string; color: string; fs: number }) {
  const style: CSSProperties = {
    padding: `${fs * 0.34}px ${fs * 0.72}px`,
    borderRadius: 999,
    background: `${color}1A`,
    color,
    border: `1px solid ${color}55`,
    fontSize: fs,
    fontWeight: 600,
    letterSpacing: '-0.005em',
    display: 'inline-flex',
    alignItems: 'center',
    gap: fs * 0.4,
  };
  return (
    <div style={style}>
      <span
        style={{
          width: fs * 0.42,
          height: fs * 0.42,
          borderRadius: 999,
          background: color,
          boxShadow: `0 0 10px ${color}88`,
        }}
      />
      {label}
    </div>
  );
}

// Compact company logo — colored square with a single letter. Not the real
// brand marks — a clean, neutral stand-in with the brand's dominant colour.
function BrandMark({
  size,
  color,
  letter,
}: {
  size: number;
  color: string;
  letter: string;
}) {
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        background: color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size * 0.55,
        fontWeight: 700,
        color: '#FFFFFF',
        letterSpacing: '-0.05em',
        boxShadow: `0 8px 18px -8px ${color}88`,
        flexShrink: 0,
      }}
    >
      {letter}
    </div>
  );
}

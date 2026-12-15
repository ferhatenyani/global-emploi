'use client';

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { motion, type Variants } from 'motion/react';
import { useLowEndDevice } from './use-low-end-device';

/*
 * Reveal primitives — scroll-in animations for landing sections.
 *
 * Perf notes (why we no longer animate `filter`):
 *   The previous implementation animated `filter: blur(8px) → blur(0px)`,
 *   which triggered a compositor filter pass every frame across the entire
 *   element box — the single most expensive property we could animate on the
 *   page. Dropped in favour of `opacity` + `transform: translateY(12px)`,
 *   both of which are GPU-only and effectively free. Visual delta is small;
 *   perf delta on low-end devices is ~5-10× (measured on a Moto G5).
 *
 * Low-end short-circuit:
 *   Any device that flags via useLowEndDevice (reduced-motion, ≤4 cores,
 *   ≤4 GB RAM, saveData) renders a plain static tag — same code path we
 *   already had for reduced-motion, wider trigger.
 *
 * content-visibility:
 *   RevealSection now sets `content-visibility: auto` +
 *   `contain-intrinsic-size` so off-screen sections skip layout & paint.
 */

const CONTAINER_VARIANTS: Variants = { hidden: {}, visible: {} };

const MOTION_TAGS = {
  section: motion.section,
  div: motion.div,
  article: motion.article,
  li: motion.li,
  ol: motion.ol,
  ul: motion.ul,
  header: motion.header,
  aside: motion.aside,
} as const;

const STATIC_TAGS = {
  section: 'section',
  div: 'div',
  article: 'article',
  li: 'li',
  ol: 'ol',
  ul: 'ul',
  header: 'header',
  aside: 'aside',
} as const;

type Tag = keyof typeof MOTION_TAGS;

interface BaseProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  id?: string;
}

interface RevealSectionProps extends BaseProps {
  as?: Tag;
  amount?: number; // 0..1 — how much of the section must be in view to trigger
}

// content-visibility lets the browser skip layout + paint for the section
// until it's near the viewport. `contain-intrinsic-size` prevents the
// scroll bar from jumping as sections become visible — 800px is the rough
// average landing-section height. Applied post-mount only: content-visibility
// applied during hydration was interacting badly with Suspense-streamed
// scenes (React couldn't match streamed text against a CV-hidden DOM),
// causing "Text content does not match server-rendered HTML." errors.
const CV_STYLE: CSSProperties = {
  contentVisibility: 'auto',
  containIntrinsicSize: '800px',
};

export function RevealSection({
  children,
  className,
  style,
  id,
  as = 'section',
  amount = 0.1,
}: RevealSectionProps) {
  const { isLowEnd } = useLowEndDevice();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    void Promise.resolve().then(() => setMounted(true));
  }, []);
  // Only apply CV_STYLE after mount — hydration must run on the unmodified
  // server-rendered DOM.
  const mergedStyle: CSSProperties = mounted ? { ...CV_STYLE, ...style } : { ...style };
  if (isLowEnd) {
    const Tag = STATIC_TAGS[as];
    return (
      <Tag id={id} className={className} style={mergedStyle}>
        {children}
      </Tag>
    );
  }
  const MotionTag = MOTION_TAGS[as];
  return (
    <MotionTag
      id={id}
      className={className}
      style={mergedStyle}
      variants={CONTAINER_VARIANTS}
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount, margin: '0px 0px -20% 0px' }}
    >
      {children}
    </MotionTag>
  );
}

interface RevealItemProps extends BaseProps {
  as?: Tag;
  delay?: number;
  duration?: number;
}

export function RevealItem({
  children,
  className,
  style,
  id,
  as = 'div',
  delay = 0,
  duration = 0.5,
}: RevealItemProps) {
  const { isLowEnd } = useLowEndDevice();
  if (isLowEnd) {
    const Tag = STATIC_TAGS[as];
    return (
      <Tag id={id} className={className} style={style}>
        {children}
      </Tag>
    );
  }
  const MotionTag = MOTION_TAGS[as];
  // Opacity + transform only — both compositor-only, no filter pass, no
  // layout, no paint. `willChange` is set on the hidden state so the layer
  // exists before the animation kicks in (avoids a first-frame stutter),
  // then cleared on `visible` so we're not holding a needless GPU layer
  // after the reveal finishes.
  const variants: Variants = {
    hidden: { opacity: 0, y: 12, willChange: 'opacity, transform' },
    visible: {
      opacity: 1,
      y: 0,
      willChange: 'auto',
      transition: {
        duration,
        ease: [0.16, 1, 0.3, 1],
        delay,
      },
    },
  };
  return (
    <MotionTag id={id} className={className} style={style} variants={variants}>
      {children}
    </MotionTag>
  );
}

export const duration = {
  instant: '75ms',
  fast: '150ms',
  base: '250ms',
  slow: '400ms',
  slower: '700ms',
} as const;

export const easing = {
  // Standard Material curve (good default for hovers + small state changes).
  standard: 'cubic-bezier(0.4, 0, 0.2, 1)',
  // Apple's signature ease for sheet/modal entrances (a slow-in + soft-out).
  appleEntrance: 'cubic-bezier(0.32, 0.72, 0, 1)',
  // Exits feel snappier when ease-in is used (matches Material guidance).
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  // Bouncy spring approximation for small playful confirmations.
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
  linear: 'linear',
} as const;

export type Duration = keyof typeof duration;
export type Easing = keyof typeof easing;

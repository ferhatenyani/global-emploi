// Two web faces are loaded via next/font in each app's root layout and
// exposed as CSS variables:
//   --font-sans     · Inter                (both apps)
//   --font-display  · Bricolage Grotesque  (web only — landing display face)
// The stack still leads with the CSS var so pages get the loaded web font, and
// falls back to Apple system fonts / Segoe UI / Roboto if the variable never
// resolves (e.g. admin using `font-display`, or a page that ships without the
// font provider). Apps that don't load --font-display fall through cleanly to
// the sans stack — one preset serves both.
export const fontFamilies = {
  sans: [
    'var(--font-sans)',
    '-apple-system',
    'BlinkMacSystemFont',
    '"SF Pro Text"',
    '"SF Pro Display"',
    '"Inter"',
    '"Segoe UI"',
    'Roboto',
    'system-ui',
    'sans-serif',
  ].join(', '),
  display: [
    'var(--font-display)',
    'var(--font-sans)',
    '-apple-system',
    'BlinkMacSystemFont',
    '"SF Pro Display"',
    '"Inter"',
    '"Segoe UI"',
    'Roboto',
    'system-ui',
    'sans-serif',
  ].join(', '),
  mono: [
    '"SF Mono"',
    'ui-monospace',
    'Menlo',
    'Monaco',
    '"Cascadia Mono"',
    'Consolas',
    'monospace',
  ].join(', '),
} as const;

// Scale: 12-16-20-24-30-36-48-60. Body anchors at 16 to satisfy a11y +
// iOS zoom-on-focus rules. Display sizes (>=4xl) get tighter tracking,
// which is how SF Pro Display switches metrics around 20pt.
export const fontSize = {
  xs: ['0.75rem', { lineHeight: '1rem', letterSpacing: '0' }],
  sm: ['0.875rem', { lineHeight: '1.25rem', letterSpacing: '0' }],
  base: ['1rem', { lineHeight: '1.5rem', letterSpacing: '0' }],
  lg: ['1.125rem', { lineHeight: '1.75rem', letterSpacing: '-0.005em' }],
  xl: ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '-0.01em' }],
  '2xl': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.015em' }],
  '3xl': ['1.875rem', { lineHeight: '2.25rem', letterSpacing: '-0.02em' }],
  '4xl': ['2.25rem', { lineHeight: '2.5rem', letterSpacing: '-0.025em' }],
  '5xl': ['3rem', { lineHeight: '1.1', letterSpacing: '-0.03em' }],
  '6xl': ['3.75rem', { lineHeight: '1.05', letterSpacing: '-0.035em' }],
} as const;

export const fontWeight = {
  regular: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
} as const;

export const lineHeight = {
  none: '1',
  tight: '1.15',
  snug: '1.3',
  normal: '1.5',
  relaxed: '1.7',
} as const;

export const letterSpacing = {
  tighter: '-0.04em',
  tight: '-0.02em',
  normal: '0',
  wide: '0.02em',
  wider: '0.04em',
} as const;

export type FontSize = keyof typeof fontSize;

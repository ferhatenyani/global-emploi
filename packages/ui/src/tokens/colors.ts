// JobMarket palette. Three semantic accents anchor the whole system:
//   primary   500 = #1A88FF  (bright, confident blue — CTAs, focus, nav)
//   secondary 500 = #16C47F  (fresh green — positive states, healthy)
//   accent    500 = #FFB400  (warm amber — highlights, degraded/attention)
//   success   500 = #34C759  (kept aligned with iOS system green)
//   warning   500 = #FF9500  (kept aligned with iOS system orange)
//   error     500 = #FF3B30  (kept aligned with iOS system red)
//   info      500 = #5AC8FA  (kept aligned with iOS system teal)
// Each scale is hand-tuned: lower steps are tints (toward paper white),
// upper steps darken with a slight chroma boost to keep saturation alive
// on big surfaces.

export const palette = {
  primary: {
    50: '#F1F8FF',
    100: '#DEECFF',
    200: '#BAD8FF',
    300: '#8CBFFF',
    400: '#4EA1FF',
    500: '#1A88FF',
    600: '#006FE6',
    700: '#0057B8',
    800: '#004189',
    900: '#002D5E',
    950: '#001A38',
  },
  secondary: {
    50: '#EAFBF3',
    100: '#CFF6E1',
    200: '#A2ECC5',
    300: '#66DBA0',
    400: '#30CB88',
    500: '#16C47F',
    600: '#0FA268',
    700: '#0C8054',
    800: '#0A6042',
    900: '#073F2C',
    950: '#042317',
  },
  accent: {
    50: '#FFF8E5',
    100: '#FFEEBF',
    200: '#FFDF85',
    300: '#FFCE47',
    400: '#FFC01F',
    500: '#FFB400',
    600: '#D69300',
    700: '#A97300',
    800: '#7B5400',
    900: '#523700',
    950: '#2A1B00',
  },
  neutral: {
    // Apple's grays are warm-cool with a faint blue tilt at the dark end.
    50: '#FAFAFC',
    100: '#F4F4F7',
    150: '#EDEDF0',
    200: '#E4E4E9',
    300: '#D1D1D6',
    400: '#A8A8B0',
    500: '#86868E',
    600: '#636369',
    700: '#48484E',
    800: '#2C2C30',
    850: '#1F1F22',
    900: '#161618',
    950: '#0A0A0B',
  },
  success: {
    50: '#E8FAEF',
    100: '#CFF4DD',
    200: '#A3E8BC',
    300: '#6CD897',
    400: '#3DCB76',
    500: '#34C759',
    600: '#28A547',
    700: '#1F8038',
    800: '#175E29',
    900: '#0E3D1B',
    950: '#05210E',
  },
  warning: {
    50: '#FFF6E8',
    100: '#FFEACA',
    200: '#FFD495',
    300: '#FFBA5D',
    400: '#FFA32A',
    500: '#FF9500',
    600: '#D67A00',
    700: '#A95F00',
    800: '#7B4500',
    900: '#522E00',
    950: '#2A1800',
  },
  error: {
    50: '#FEECEA',
    100: '#FCD3D0',
    200: '#FAA7A0',
    300: '#F77B70',
    400: '#F65343',
    500: '#FF3B30',
    600: '#D02A20',
    700: '#A21F18',
    800: '#75150F',
    900: '#4B0C08',
    950: '#270503',
  },
  info: {
    50: '#EAF8FE',
    100: '#D0F0FD',
    200: '#A6E3FB',
    300: '#7AD4F8',
    400: '#5AC8FA',
    500: '#5AC8FA',
    600: '#36A8DC',
    700: '#2587B5',
    800: '#19658A',
    900: '#0E445E',
    950: '#062534',
  },
} as const;

// Semantic tokens (resolved from the palette). Both light and dark variants are
// declared explicitly so the Tailwind preset can wire them up as CSS variables
// and switch via the `dark` class without code-level branching.
export const semanticLight = {
  bg: palette.neutral[50],
  surface: '#FFFFFF',
  'surface-elevated': '#FFFFFF',
  'surface-muted': palette.neutral[100],
  text: palette.neutral[900],
  'text-secondary': palette.neutral[700],
  'text-tertiary': palette.neutral[500],
  'text-inverse': '#FFFFFF',
  border: palette.neutral[200],
  'border-strong': palette.neutral[300],
  // Overlay scrim used by modals/drawers on top of content.
  overlay: 'rgba(0, 0, 0, 0.40)',
  // Primary-blue selection / text highlight.
  selection: 'rgba(26, 136, 255, 0.20)',
} as const;

export const semanticDark = {
  bg: palette.neutral[950],
  surface: palette.neutral[900],
  'surface-elevated': palette.neutral[850],
  'surface-muted': palette.neutral[850],
  text: palette.neutral[50],
  'text-secondary': palette.neutral[300],
  'text-tertiary': palette.neutral[400],
  'text-inverse': palette.neutral[950],
  border: palette.neutral[800],
  'border-strong': palette.neutral[700],
  overlay: 'rgba(0, 0, 0, 0.60)',
  selection: 'rgba(78, 161, 255, 0.30)',
} as const;

export type Palette = typeof palette;
export type SemanticTokens = typeof semanticLight;

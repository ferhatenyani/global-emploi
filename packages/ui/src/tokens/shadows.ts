// Apple-style: low blur, low opacity, layered. Two layers per shadow gives the
// "soft + crisp edge" look (ambient + key) instead of a single muddy blur.
export const shadows = {
  xs: '0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 1px 1px 0 rgba(15, 23, 42, 0.03)',
  sm: '0 1px 3px 0 rgba(15, 23, 42, 0.06), 0 1px 2px 0 rgba(15, 23, 42, 0.04)',
  md: '0 4px 8px -2px rgba(15, 23, 42, 0.08), 0 2px 4px -2px rgba(15, 23, 42, 0.04)',
  lg: '0 12px 24px -8px rgba(15, 23, 42, 0.12), 0 4px 8px -4px rgba(15, 23, 42, 0.06)',
  xl: '0 24px 48px -12px rgba(15, 23, 42, 0.18), 0 8px 16px -8px rgba(15, 23, 42, 0.08)',
  // Apple-blue focus ring at 30% opacity, 4px halo.
  focus: '0 0 0 4px rgba(0, 122, 255, 0.30)',
  'focus-error': '0 0 0 4px rgba(255, 59, 48, 0.30)',
  // Inverse for dark mode: cooler/blacker base.
  'xs-dark': '0 1px 2px 0 rgba(0, 0, 0, 0.30), 0 1px 1px 0 rgba(0, 0, 0, 0.20)',
  'sm-dark': '0 1px 3px 0 rgba(0, 0, 0, 0.40), 0 1px 2px 0 rgba(0, 0, 0, 0.30)',
  'md-dark': '0 4px 8px -2px rgba(0, 0, 0, 0.45), 0 2px 4px -2px rgba(0, 0, 0, 0.30)',
  'lg-dark': '0 12px 24px -8px rgba(0, 0, 0, 0.55), 0 4px 8px -4px rgba(0, 0, 0, 0.35)',
  'xl-dark': '0 24px 48px -12px rgba(0, 0, 0, 0.65), 0 8px 16px -8px rgba(0, 0, 0, 0.45)',
} as const;

export type Shadow = keyof typeof shadows;

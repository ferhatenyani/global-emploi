export const radius = {
  none: '0px',
  xs: '4px',
  sm: '8px',
  md: '12px',
  lg: '16px',
  xl: '20px',
  '2xl': '28px',
  '3xl': '36px',
  full: '9999px',
} as const;

export type Radius = keyof typeof radius;

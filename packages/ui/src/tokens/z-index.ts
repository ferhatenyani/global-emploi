export const zIndex = {
  base: 0,
  raised: 10,
  sticky: 20,
  fixed: 30,
  drawer: 40,
  modal: 50,
  popover: 60,
  toast: 70,
  tooltip: 80,
  progress: 90,
} as const;

export type ZIndex = keyof typeof zIndex;

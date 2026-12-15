import type { Config } from 'tailwindcss';
import { palette } from './colors';
import { fontFamilies, fontSize, fontWeight, letterSpacing, lineHeight } from './typography';
import { spacing } from './spacing';
import { radius } from './radius';
import { shadows } from './shadows';
import { duration, easing } from './motion';
import { breakpoints } from './breakpoints';
import { zIndex } from './z-index';

// The preset purposely uses CSS variables (defined in styles.css) for semantic
// tokens so consumers can switch themes by toggling a class on <html>.
const preset = {
  darkMode: 'class',
  theme: {
    screens: { ...breakpoints },
    fontFamily: {
      sans: [fontFamilies.sans],
      display: [fontFamilies.display],
      mono: [fontFamilies.mono],
    },
    fontSize: {
      ...(fontSize as unknown as Record<string, [string, { lineHeight: string; letterSpacing: string }]>),
    },
    fontWeight: { ...fontWeight },
    lineHeight: { ...lineHeight },
    letterSpacing: { ...letterSpacing },
    extend: {
      colors: {
        // Primary scale resolves from CSS variables so a guest can switch the
        // app's accent palette at runtime via `data-palette` on <html>. The
        // switcher varies primary only; secondary + accent are constant across
        // palette variants so the tri-color identity stays recognizable.
        primary: {
          50: 'rgb(var(--color-primary-50) / <alpha-value>)',
          100: 'rgb(var(--color-primary-100) / <alpha-value>)',
          200: 'rgb(var(--color-primary-200) / <alpha-value>)',
          300: 'rgb(var(--color-primary-300) / <alpha-value>)',
          400: 'rgb(var(--color-primary-400) / <alpha-value>)',
          500: 'rgb(var(--color-primary-500) / <alpha-value>)',
          600: 'rgb(var(--color-primary-600) / <alpha-value>)',
          700: 'rgb(var(--color-primary-700) / <alpha-value>)',
          800: 'rgb(var(--color-primary-800) / <alpha-value>)',
          900: 'rgb(var(--color-primary-900) / <alpha-value>)',
          950: 'rgb(var(--color-primary-950) / <alpha-value>)',
        },
        secondary: {
          50: 'rgb(var(--color-secondary-50) / <alpha-value>)',
          100: 'rgb(var(--color-secondary-100) / <alpha-value>)',
          200: 'rgb(var(--color-secondary-200) / <alpha-value>)',
          300: 'rgb(var(--color-secondary-300) / <alpha-value>)',
          400: 'rgb(var(--color-secondary-400) / <alpha-value>)',
          500: 'rgb(var(--color-secondary-500) / <alpha-value>)',
          600: 'rgb(var(--color-secondary-600) / <alpha-value>)',
          700: 'rgb(var(--color-secondary-700) / <alpha-value>)',
          800: 'rgb(var(--color-secondary-800) / <alpha-value>)',
          900: 'rgb(var(--color-secondary-900) / <alpha-value>)',
          950: 'rgb(var(--color-secondary-950) / <alpha-value>)',
        },
        accent: {
          50: 'rgb(var(--color-accent-50) / <alpha-value>)',
          100: 'rgb(var(--color-accent-100) / <alpha-value>)',
          200: 'rgb(var(--color-accent-200) / <alpha-value>)',
          300: 'rgb(var(--color-accent-300) / <alpha-value>)',
          400: 'rgb(var(--color-accent-400) / <alpha-value>)',
          500: 'rgb(var(--color-accent-500) / <alpha-value>)',
          600: 'rgb(var(--color-accent-600) / <alpha-value>)',
          700: 'rgb(var(--color-accent-700) / <alpha-value>)',
          800: 'rgb(var(--color-accent-800) / <alpha-value>)',
          900: 'rgb(var(--color-accent-900) / <alpha-value>)',
          950: 'rgb(var(--color-accent-950) / <alpha-value>)',
        },
        neutral: palette.neutral,
        success: palette.success,
        warning: palette.warning,
        error: palette.error,
        info: palette.info,
        // Semantic colors map to CSS variables declared in styles.css.
        bg: 'rgb(var(--color-bg) / <alpha-value>)',
        surface: 'rgb(var(--color-surface) / <alpha-value>)',
        'surface-elevated': 'rgb(var(--color-surface-elevated) / <alpha-value>)',
        'surface-muted': 'rgb(var(--color-surface-muted) / <alpha-value>)',
        text: 'rgb(var(--color-text) / <alpha-value>)',
        'text-secondary': 'rgb(var(--color-text-secondary) / <alpha-value>)',
        'text-tertiary': 'rgb(var(--color-text-tertiary) / <alpha-value>)',
        'text-inverse': 'rgb(var(--color-text-inverse) / <alpha-value>)',
        border: 'rgb(var(--color-border) / <alpha-value>)',
        'border-strong': 'rgb(var(--color-border-strong) / <alpha-value>)',
      },
      spacing: { ...spacing },
      borderRadius: { ...radius },
      boxShadow: { ...shadows },
      transitionDuration: { ...duration },
      transitionTimingFunction: { ...easing },
      zIndex: Object.fromEntries(
        Object.entries(zIndex).map(([k, v]) => [k, String(v)]),
      ),
      ringWidth: { 4: '4px' },
      ringColor: {
        DEFAULT: 'rgba(26, 136, 255, 0.30)',
        error: 'rgba(255, 59, 48, 0.30)',
      },
      minHeight: { 'tap': '44px' },
      minWidth: { 'tap': '44px' },
      keyframes: {
        fadeIn: {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        scaleIn: {
          from: { opacity: '0', transform: 'scale(0.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        slideUp: {
          from: { opacity: '0', transform: 'translateY(8px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        slideInRight: {
          from: { transform: 'translateX(100%)' },
          to: { transform: 'translateX(0)' },
        },
        slideInBottom: {
          from: { transform: 'translateY(100%)' },
          to: { transform: 'translateY(0)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
        indeterminate: {
          '0%': { transform: 'translateX(-100%) scaleX(0.4)' },
          '50%': { transform: 'translateX(0%) scaleX(0.6)' },
          '100%': { transform: 'translateX(100%) scaleX(0.4)' },
        },
      },
      animation: {
        'fade-in': 'fadeIn 250ms cubic-bezier(0.32, 0.72, 0, 1) both',
        'scale-in': 'scaleIn 250ms cubic-bezier(0.32, 0.72, 0, 1) both',
        'slide-up': 'slideUp 250ms cubic-bezier(0.32, 0.72, 0, 1) both',
        'slide-in-right': 'slideInRight 300ms cubic-bezier(0.32, 0.72, 0, 1) both',
        'slide-in-bottom': 'slideInBottom 300ms cubic-bezier(0.32, 0.72, 0, 1) both',
        shimmer: 'shimmer 1.6s linear infinite',
        indeterminate: 'indeterminate 1.4s cubic-bezier(0.65, 0.05, 0.36, 1) infinite',
      },
    },
  },
  plugins: [],
} satisfies Partial<Config>;

export default preset;

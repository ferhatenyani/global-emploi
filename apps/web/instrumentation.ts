import * as Sentry from '@sentry/nextjs';

// Sentry's per-runtime init. Runs once at server/edge boot.
// Init is a no-op when NEXT_PUBLIC_SENTRY_DSN is unset (e.g. local dev without
// a key), so the SDK stays neutral until the env is wired.
export async function register() {
  const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
  if (!dsn) return;

  const common = {
    dsn,
    environment: process.env.NODE_ENV,
    // Full trace sampling for now; tune down (e.g. 0.1) once we see volume.
    tracesSampleRate: 1.0,
  } as const;

  if (process.env.NEXT_RUNTIME === 'nodejs') Sentry.init(common);
  if (process.env.NEXT_RUNTIME === 'edge') Sentry.init(common);
}

// Required by Next 15+ to forward server-side request errors to Sentry.
export const onRequestError = Sentry.captureRequestError;

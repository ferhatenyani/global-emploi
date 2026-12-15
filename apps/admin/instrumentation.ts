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
    tracesSampleRate: 1.0,
  } as const;

  if (process.env.NEXT_RUNTIME === 'nodejs') Sentry.init(common);
  if (process.env.NEXT_RUNTIME === 'edge') Sentry.init(common);
}

export const onRequestError = Sentry.captureRequestError;

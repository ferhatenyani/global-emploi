import * as Sentry from '@sentry/nextjs';

// Browser-side init. Fires on first page load in the client bundle.
// No-op when NEXT_PUBLIC_SENTRY_DSN is unset.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    tracesSampleRate: 1.0,
    // Session Replay left off for MVP — adds ~50KB to bundle. Turn on later:
    //   replaysOnErrorSampleRate: 1.0,
    //   integrations: [Sentry.replayIntegration()],
  });
}

// Required by Next 15+ to instrument client-side navigation.
export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

import * as Sentry from '@sentry/nextjs';
import { dataCollection, sentryDsn, tracesSampleRate } from './lib/sentry-options';

if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    tracesSampleRate,
    dataCollection,
    // Same-origin (served by the website's server), so the CSP's connect-src 'self' covers it and ad blockers
    // don't drop crash reports.
    tunnel: true,
    // Replays only for sessions that hit an error, with every text, input and image masked by default.
    integrations: [
      Sentry.replayIntegration({ maskAllText: true, maskAllInputs: true, blockAllMedia: true }),
    ],
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1,
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

import * as Sentry from '@sentry/nextjs';
import { dataCollection, sentryDsn, tracesSampleRate } from './lib/sentry-options';

if (sentryDsn)
  Sentry.init({
    dsn: sentryDsn,
    tracesSampleRate,
    dataCollection,
    integrations: [
      // Forwards the browser's reports (tunnel: true in instrumentation-client.ts), only for this project's DSN.
      Sentry.serveTunnelIntegration(),
      // Server warnings and errors (Next.js reports through console) become Sentry logs next to their errors.
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
    ],
    _experiments: { agentSetupComplete: true },
  });

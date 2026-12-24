import * as Sentry from '@sentry/react-native';
import * as Updates from 'expo-updates';
import type { AppEnvironment } from '../config';

let started = false;

/**
 * Crash and error reporting for store builds (D-239). Off in development and when the build has no DSN
 * (EXPO_PUBLIC_SENTRY_DSN). Events carry the app version and the OTA update id, so a crash maps to the exact
 * JavaScript that ran. No personal data by default (Sentry's default): we add the account id only, never the phone number or name.
 */
export function startCrashReporting(env: AppEnvironment): void {
  if (started || __DEV__ || !env.sentryDsn) return;
  started = true;
  Sentry.init({
    dsn: env.sentryDsn,
    release: `touchgrass@${env.appVersion}`,
    dist: Updates.updateId ?? 'embedded',
    environment: Updates.channel ?? 'production',
    tracesSampleRate: 0.1,
    // Structure, never personal data (D-241). The SDK sends no IP or user fields beyond our account id; we also
    // drop accessibility identifiers and strip request URLs' queries (search terms, signed links, coordinates).
    reportAccessibilityIdentifier: false,
    beforeBreadcrumb: (crumb) => {
      const url: unknown = crumb.data?.url;
      if (typeof url === 'string' && crumb.data) crumb.data.url = url.split('?')[0];
      return crumb;
    },
    // Replays only for sessions that crash or error, with every text, image and vector masked.
    integrations: [
      Sentry.mobileReplayIntegration({
        maskAllText: true,
        maskAllImages: true,
        maskAllVectors: true,
      }),
    ],
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 1,
  });
  Sentry.setTag('runtimeVersion', Updates.runtimeVersion ?? 'unknown');
}

export function reportError(error: unknown): void {
  if (started) Sentry.captureException(error);
}

export function setCrashUser(userId: string | null): void {
  if (started) Sentry.setUser(userId ? { id: userId } : null);
}

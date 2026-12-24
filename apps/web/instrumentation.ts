import * as Sentry from '@sentry/nextjs';

export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') await import('./sentry.server.config');
}

/** Errors from Server Components, route handlers and the admin proxy. */
export const onRequestError = Sentry.captureRequestError;

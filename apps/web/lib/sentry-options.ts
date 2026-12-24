import type { BrowserOptions } from '@sentry/nextjs';

/**
 * Shared Sentry settings for the website's browser and server SDKs (D-241). Off unless the build had
 * NEXT_PUBLIC_SENTRY_DSN (the touchgrass-web project), so local runs and Playwright send nothing.
 */
export const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;

const production = process.env.NODE_ENV === 'production';

/** Every trace in development (to see one when checking the setup), a tenth in production. */
export const tracesSampleRate = production ? 0.1 : 1;

/**
 * Structure, never personal data: the admin console and checkout handle phone numbers, payment references and
 * signed links, so no bodies, cookies, query strings, IP addresses or local variables leave the server.
 */
export const dataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { allow: ['user-agent', 'content-type', 'accept-language'] },
    response: false,
  },
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} satisfies NonNullable<BrowserOptions['dataCollection']>;

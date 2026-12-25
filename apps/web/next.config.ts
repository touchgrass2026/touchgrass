import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';

/** Origin media is served from (CloudFront in production, local object storage in development). */
function mediaOrigin(): string | null {
  const base = process.env.MEDIA_PUBLIC_BASE_URL;
  if (!base) return null;
  try {
    return new URL(base).origin;
  } catch {
    return null;
  }
}

const dev = process.env.NODE_ENV !== 'production';
/**
 * Content-Security-Policy (Phase 12 security review): same-origin scripts, styles and requests; images from
 * HTTPS and the media origin; the live-location viewer's OpenStreetMap frame is the only frame allowed, and
 * nothing may frame these pages. Next.js's inline bootstrap scripts need 'unsafe-inline'; dev needs eval.
 */
function cspFor(
  extra: { script?: string[]; connect?: string[]; frame?: string[]; form?: string[] } = {},
): string {
  const more = (list: string[] | undefined) => (list?.length ? ` ${list.join(' ')}` : '');
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}${more(extra.script)}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https:${mediaOrigin() ? ` ${mediaOrigin() ?? ''}` : ''}`,
    "font-src 'self' data:",
    // Sentry Session Replay compresses recordings in a blob: worker (D-241).
    "worker-src 'self' blob:",
    `connect-src 'self'${dev ? ' ws:' : ''}${more(extra.connect)}`,
    `frame-src https://www.openstreetmap.org${more(extra.frame)}`,
    "frame-ancestors 'none'",
    "base-uri 'self'",
    `form-action 'self'${more(extra.form)}`,
    "object-src 'none'",
  ].join('; ');
}

/**
 * The admin sign-in page alone also allows Firebase phone sign-in (D-167): its invisible reCAPTCHA and
 * Google's identity endpoints. Every other page keeps the strict policy.
 */
const adminLoginCsp = cspFor({
  script: ['https://www.google.com', 'https://www.gstatic.com', 'https://apis.google.com'],
  connect: [
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://www.google.com',
    'https://recaptchaenterprise.googleapis.com',
  ],
  frame: ['https://www.google.com', 'https://recaptcha.google.com', 'https://*.firebaseapp.com'],
});

/**
 * The web checkout (D-236) alone loads Cashfree's JS SDK and opens its checkout in a frame: the SDK host for the
 * script, Cashfree's sandbox and production hosts for its requests and frames. The SDK opens the checkout by
 * posting a hidden form into that frame, so those hosts are also form targets (D-242: without them "Pay now"
 * did nothing in production).
 */
const CASHFREE = [
  'https://sdk.cashfree.com',
  'https://sandbox.cashfree.com',
  'https://api.cashfree.com',
  'https://payments.cashfree.com',
  'https://payments-test.cashfree.com',
];
const checkoutCsp = cspFor({
  script: ['https://sdk.cashfree.com'],
  connect: CASHFREE,
  frame: CASHFREE,
  form: CASHFREE,
});

const securityHeaders = [
  { key: 'Content-Security-Policy', value: cspFor() },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
];

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ['@touchgrass/shared'],
  headers() {
    return Promise.resolve([
      { source: '/:path*', headers: securityHeaders },
      // Later entries win for the same header.
      {
        source: '/admin/login',
        headers: [{ key: 'Content-Security-Policy', value: adminLoginCsp }],
      },
      { source: '/pay/:path*', headers: [{ key: 'Content-Security-Policy', value: checkoutCsp }] },
    ]);
  },
};

/**
 * Sentry (D-241): source maps upload to the touchgrass-web project only when the build has SENTRY_AUTH_TOKEN
 * (Railway build variable), and are deleted from the public output afterwards.
 */
export default withSentryConfig(config, {
  org: 'touchgrass-5t',
  project: 'touchgrass-web',
  authToken: process.env.SENTRY_AUTH_TOKEN,
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN, delete: true },
  widenClientFileUpload: true,
  silent: !process.env.CI,
  telemetry: false,
});

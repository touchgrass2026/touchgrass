import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEV_PAYOUT_DETAILS_KEY,
  EnvValidationError,
  loadEnv,
  payoutDetailsKeyOf,
  payoutMethodOf,
  productionEnvWarnings,
} from './env.js';
import { testEnv } from '../test-support/env.js';

const base = {
  DATABASE_URL: 'postgres://x',
  REDIS_URL: 'redis://x',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  TOKEN_HASH_PEPPER: 'b'.repeat(32),
  SIGNED_URL_SECRET: 'c'.repeat(32),
};

describe('env', () => {
  it('applies defaults (fake adapters, India locale ports)', () => {
    const env = testEnv();
    expect(env.SMS_PROVIDER).toBe('fake');
    expect(env.API_PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toContain('http://localhost:3000');
  });
  it('parses csv and booleans', () => {
    const env = loadEnv({
      ...base,
      CORS_ORIGINS: 'https://a.app, https://b.app,',
      S3_FORCE_PATH_STYLE: 'true',
    });
    expect(env.CORS_ORIGINS).toEqual(['https://a.app', 'https://b.app']);
    expect(env.S3_FORCE_PATH_STYLE).toBe(true);
  });
  it('requires provider keys when real providers are selected', () => {
    expect(() => loadEnv({ ...base, SMS_PROVIDER: 'msg91' })).toThrow(/MSG91_AUTH_KEY/);
    expect(() => loadEnv({ ...base, PAYMENTS_PROVIDER: 'razorpay', RAZORPAY_KEY_ID: 'k' })).toThrow(
      /RAZORPAY_KEY_SECRET/,
    );
  });
  it('cashfree needs its keys, pays hosts manually and seals payout details in production (D-236)', () => {
    expect(() => loadEnv({ ...base, PAYMENTS_PROVIDER: 'cashfree', CASHFREE_APP_ID: 'a' })).toThrow(
      /CASHFREE_SECRET_KEY/,
    );
    const cf = loadEnv({
      ...base,
      PAYMENTS_PROVIDER: 'cashfree',
      CASHFREE_APP_ID: 'a',
      CASHFREE_SECRET_KEY: 's',
    });
    expect(cf.CASHFREE_ENV).toBe('sandbox');
    // D-244: a test pair alone runs test mode; live mode still needs the live pair; the test pair goes in twos.
    const testOnly = { ...base, PAYMENTS_PROVIDER: 'cashfree', CASHFREE_TEST_APP_ID: 't' };
    expect(() => loadEnv(testOnly)).toThrow(/CASHFREE_TEST_SECRET_KEY/);
    expect(loadEnv({ ...testOnly, CASHFREE_TEST_SECRET_KEY: 'ts' }).CASHFREE_TEST_APP_ID).toBe('t');
    expect(() =>
      loadEnv({ ...testOnly, CASHFREE_TEST_SECRET_KEY: 'ts', CASHFREE_ENV: 'production' }),
    ).toThrow(/CASHFREE_APP_ID/);
    expect(payoutMethodOf(cf)).toBe('manual');
    expect(payoutMethodOf({ PAYMENTS_PROVIDER: 'razorpay', PAYOUT_METHOD: undefined })).toBe(
      'route',
    );
    expect(payoutMethodOf({ PAYMENTS_PROVIDER: 'fake', PAYOUT_METHOD: 'route' })).toBe('route');
    expect(() =>
      loadEnv({
        ...base,
        PAYMENTS_PROVIDER: 'cashfree',
        CASHFREE_APP_ID: 'a',
        CASHFREE_SECRET_KEY: 's',
        PAYOUT_METHOD: 'route',
      }),
    ).toThrow(/Cashfree payouts are manual/);
    expect(() =>
      loadEnv({
        ...base,
        NODE_ENV: 'production',
        PAYMENTS_PROVIDER: 'cashfree',
        CASHFREE_APP_ID: 'a',
        CASHFREE_SECRET_KEY: 's',
      }),
    ).toThrow(/PAYOUT_DETAILS_KEY is required/);
    expect(payoutDetailsKeyOf({ NODE_ENV: 'test', PAYOUT_DETAILS_KEY: undefined })).toBe(
      DEV_PAYOUT_DETAILS_KEY,
    );
    expect(() =>
      payoutDetailsKeyOf({ NODE_ENV: 'production', PAYOUT_DETAILS_KEY: undefined }),
    ).toThrow(/required in production/);
  });
  it('test sign-ins: valid pairs only, never 000000, never in production (staging)', () => {
    expect(loadEnv({ ...base }).OTP_DEV_BYPASS).toBe(true);
    expect(loadEnv({ ...base, OTP_DEV_BYPASS: 'false' }).OTP_DEV_BYPASS).toBe(false);
    expect(
      loadEnv({ ...base, TEST_LOGINS: '+919876543210:482913,+919812345678:730164' }).TEST_LOGINS,
    ).toBe('+919876543210:482913,+919812345678:730164');
    expect(() => loadEnv({ ...base, TEST_LOGINS: '9876543210:482913' })).toThrow(/TEST_LOGINS/);
    expect(() => loadEnv({ ...base, TEST_LOGINS: '+919876543210:000000' })).toThrow(/000000/);
    expect(() =>
      loadEnv({ ...base, NODE_ENV: 'production', TEST_LOGINS: '+919876543210:482913' }),
    ).toThrow(/TEST_LOGINS is not allowed in production/);
  });

  it('refuses fake adapters in production', () => {
    try {
      loadEnv({ ...base, NODE_ENV: 'production' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(EnvValidationError);
      expect((err as EnvValidationError).issues.join('\n')).toMatch(
        /SMS_PROVIDER=fake is not allowed in production/,
      );
      expect(loadEnv({ ...base, EMAIL_PROVIDER: 'fake' }).EMAIL_PROVIDER).toBe('fake');
    }
  });
  it('accepts the lean go-live settings file in production (D-165, D-166)', () => {
    // infra/railway/production-variables.env with its <placeholders> filled in plausibly.
    const file = readFileSync(
      new URL('../../../../infra/railway/production-variables.env', import.meta.url),
      'utf8',
    );
    const filled: Record<string, string> = {};
    for (const line of file.split('\n')) {
      const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
      if (!m?.[1]) continue;
      filled[m[1]] = (m[2] ?? '')
        .replace(/\$\{\{Redis\.REDIS_URL\}\}/, 'redis://redis.railway.internal:6379')
        .replace(/^<postgres.*>$/, 'postgres://u:p@pooler.supabase.com:5432/postgres')
        .replace(
          /^<-----BEGIN.*>$/,
          '-----BEGIN CERTIFICATE-----\\nAAAA\\n-----END CERTIFICATE-----',
        )
        // Each secret distinct (production refuses one value reused for two purposes).
        .replace(/^<secret[^>]*>$/, () => `${m[1] ?? ''}-${'s'.repeat(48)}`)
        .replace(/^<\+91.*>$/, '+919000012345')
        .replace(/^<6 digits.*>$/, '482913')
        .replace(/^<smtp:.*>$/, 'smtp://u:p@smtp-relay.brevo.com:587')
        .replace(/https:\/\/<[^>]+>/g, 'https://example.up.railway.app')
        .replace(/<[^>]+>/g, 'value');
    }
    const env = loadEnv(filled);
    expect(env).toMatchObject({
      NODE_ENV: 'production',
      SMS_PROVIDER: 'none',
      PHONE_AUTH_PROVIDER: 'firebase',
      PAYMENTS_PROVIDER: 'disabled',
      WEATHER_PROVIDER: 'none',
      MODERATION_PROVIDER: 'google-vision',
    });
  });
  it('keeps sign-in possible and fakes out of production', () => {
    expect(() => loadEnv({ ...base, SMS_PROVIDER: 'none' })).toThrow(/needs PHONE_AUTH_PROVIDER/);
    expect(() => loadEnv({ ...base, PHONE_AUTH_PROVIDER: 'firebase' })).toThrow(
      /FIREBASE_PROJECT_ID/,
    );
    expect(() => loadEnv({ ...base, MODERATION_PROVIDER: 'google-vision' })).toThrow(
      /GOOGLE_VISION_API_KEY/,
    );
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', PHONE_AUTH_PROVIDER: 'fake' })).toThrow(
      /PHONE_AUTH_PROVIDER=fake is not allowed in production/,
    );
  });
  describe('production hygiene', () => {
    const prod = {
      ...base,
      NODE_ENV: 'production',
      SMS_PROVIDER: 'none',
      PHONE_AUTH_PROVIDER: 'firebase',
      FIREBASE_PROJECT_ID: 'tg',
      PAYMENTS_PROVIDER: 'disabled',
      PUSH_PROVIDER: 'expo',
      STORAGE_PROVIDER: 's3',
      MAPS_PROVIDER: 'google',
      GOOGLE_MAPS_API_KEY: 'k',
      WEATHER_PROVIDER: 'none',
      MODERATION_PROVIDER: 'google-vision',
      GOOGLE_VISION_API_KEY: 'k',
      EMAIL_PROVIDER: 'brevo',
      BREVO_API_KEY: 'k',
      API_PUBLIC_URL: 'https://api.touchgrass.test',
      WEB_PUBLIC_URL: 'https://touchgrass.test',
      MEDIA_PUBLIC_BASE_URL: 'https://media.touchgrass.test/touchgrass-media',
      CORS_ORIGINS: 'https://touchgrass.test',
    };
    const issues = (src: Record<string, string>): string => {
      try {
        loadEnv(src);
        return '';
      } catch (err) {
        return (err as EnvValidationError).issues.join('\n');
      }
    };

    it('accepts a complete production configuration', () => {
      expect(issues(prod)).toBe('');
    });
    const warns = (src: Record<string, string>): string =>
      productionEnvWarnings(loadEnv(src)).join('\n');
    it('warns about localhost or plain-http public URLs and CORS origins', () => {
      expect(warns(prod)).toBe('');
      expect(warns({ ...prod, MEDIA_PUBLIC_BASE_URL: 'http://localhost:9000/m' })).toMatch(
        /MEDIA_PUBLIC_BASE_URL must be a public https:\/\/ URL/,
      );
      expect(warns({ ...prod, API_PUBLIC_URL: 'http://api.touchgrass.test' })).toMatch(
        /API_PUBLIC_URL must be a public https/,
      );
      expect(warns({ ...prod, WEB_PUBLIC_URL: 'https://127.0.0.1:3000' })).toMatch(
        /WEB_PUBLIC_URL must be a public https/,
      );
      expect(
        warns({ ...prod, CORS_ORIGINS: 'https://touchgrass.test,http://localhost:8081' }),
      ).toMatch(
        /CORS_ORIGINS must be a public https:\/\/ URL in production \(got http:\/\/localhost:8081\)/,
      );
      // A warning never stops the service from starting, and development keeps its localhost defaults.
      expect(issues({ ...prod, API_PUBLIC_URL: 'http://api.touchgrass.test' })).toBe('');
      expect(warns({ ...base })).toBe('');
    });
    it('warns about the example secrets and a secret reused for two purposes', () => {
      expect(
        warns({ ...prod, JWT_ACCESS_SECRET: 'dev-only-access-secret-change-me-0123456789abcdef' }),
      ).toMatch(/JWT_ACCESS_SECRET is the development example value/);
      expect(warns({ ...prod, SIGNED_URL_SECRET: 'a'.repeat(32) })).toMatch(
        /SIGNED_URL_SECRET must differ from JWT_ACCESS_SECRET/,
      );
      expect(warns({ ...base, SIGNED_URL_SECRET: 'a'.repeat(32) })).toBe('');
    });
  });
  it('rejects short secrets', () => {
    expect(() => loadEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(EnvValidationError);
  });
  it('treats empty values as unset', () => {
    const env = loadEnv({ ...base, STORE_REVIEW_PHONE: '', STORE_REVIEW_OTP: '', API_PORT: '' });
    expect(env.STORE_REVIEW_PHONE).toBeUndefined();
    expect(env.API_PORT).toBe(4000);
  });
  it('validates the store review sign-in pair', () => {
    const env = loadEnv({
      ...base,
      STORE_REVIEW_PHONE: '+919000012345',
      STORE_REVIEW_OTP: '482913',
    });
    expect(env.STORE_REVIEW_PHONE).toBe('+919000012345');
    expect(() => loadEnv({ ...base, STORE_REVIEW_PHONE: '+919000012345' })).toThrow(
      /STORE_REVIEW_OTP is required/,
    );
    expect(() => loadEnv({ ...base, STORE_REVIEW_OTP: '482913' })).toThrow(
      /STORE_REVIEW_PHONE is required/,
    );
    expect(() =>
      loadEnv({ ...base, STORE_REVIEW_PHONE: '9000012345', STORE_REVIEW_OTP: '482913' }),
    ).toThrow(/E\.164/);
    expect(() =>
      loadEnv({ ...base, STORE_REVIEW_PHONE: '+919000012345', STORE_REVIEW_OTP: '000000' }),
    ).toThrow(/development code/);
  });
});

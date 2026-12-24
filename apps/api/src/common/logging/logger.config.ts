import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { Env } from '../../config/env.js';

/** Pino with request ids and redaction of credentials and personal data. */
export function loggerParams(env: Env, service: 'api' | 'realtime' | 'worker'): Params {
  return {
    pinoHttp: {
      level: env.LOG_LEVEL,
      base: { service, version: env.APP_VERSION },
      genReqId: (req: IncomingMessage) => {
        const header = req.headers['x-request-id'];
        return typeof header === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(header)
          ? header
          : randomUUID();
      },
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          'req.headers["x-razorpay-signature"]',
          'req.headers["x-webhook-signature"]',
          'req.headers["idempotency-key"]',
          '*.phone',
          '*.phoneE164',
          '*.otp',
          '*.code',
          '*.refreshToken',
          '*.accessToken',
        ],
        censor: '[redacted]',
      },
      // Pretty lines only for a person watching a terminal; piped output (Docker, Railway, load tests) stays
      // JSON, which is far cheaper to write.
      transport:
        env.NODE_ENV === 'development' && process.stdout.isTTY
          ? { target: 'pino-pretty', options: { singleLine: true } }
          : undefined,
      // One compact line per request (D-239): method, path, status, time and the request id. Full header dumps
      // cost CPU on every request and multiplied log volume without helping anyone debug.
      serializers: {
        req: (req: { id?: unknown; method?: string; url?: string }) => ({
          id: req.id,
          method: req.method,
          url: req.url?.split('?')[0],
        }),
        res: (res: { statusCode?: number }) => ({ statusCode: res.statusCode }),
      },
      autoLogging: { ignore: (req: IncomingMessage) => req.url?.startsWith('/v1/health') ?? false },
    },
  };
}

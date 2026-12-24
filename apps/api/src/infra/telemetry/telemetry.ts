import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';
import * as Sentry from '@sentry/nestjs';

let sentryEnabled = false;

/**
 * What Sentry may collect (D-241): structure, never personal data. Request bodies carry phone numbers, OTPs and
 * messages; query strings carry tokens and coordinates; database values, job arguments and local variables can
 * hold any of these. Only a few non-identifying headers are kept, and no IP address or user fields.
 */
export const SENTRY_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: {
    request: { allow: ['user-agent', 'content-type', 'accept-language', 'x-request-id'] },
    response: false,
  },
  httpBodies: [],
  urlQueryParams: false,
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} satisfies Sentry.NodeOptions['dataCollection'];

/** Must run before any other import that should be instrumented. No-ops when not configured. */
export function initTelemetry(service: string, source: NodeJS.ProcessEnv = process.env): void {
  // Empty values count as unset, as in loadEnv.
  const dsn = source.SENTRY_DSN?.trim();
  if (dsn) {
    const production = source.NODE_ENV === 'production';
    Sentry.init({
      dsn,
      environment: source.NODE_ENV,
      // Railway sets the deployed commit, so an issue links to the deploy that introduced it.
      release: source.APP_VERSION?.trim() || source.RAILWAY_GIT_COMMIT_SHA?.trim() || undefined,
      serverName: `touchgrass-${service}`,
      // Every trace locally (to see one when checking the setup), a tenth in production.
      tracesSampleRate: production ? 0.1 : 1,
      dataCollection: SENTRY_DATA_COLLECTION,
      // Pino warnings and errors become Sentry logs (on by default in this SDK), linked to their trace. Request
      // logs (info) stay in Railway only: they are most of the volume and repeat what tracing shows.
      integrations: [Sentry.pinoIntegration({ log: { levels: ['warn', 'error', 'fatal'] } })],
      initialScope: { tags: { service } },
    });
    sentryEnabled = true;
  }
  const endpoint = source.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (endpoint) {
    const sdk = new NodeSDK({
      serviceName: `touchgrass-${service}`,
      traceExporter: new OTLPTraceExporter({ url: `${endpoint.replace(/\/$/, '')}/v1/traces` }),
      instrumentations: [
        getNodeAutoInstrumentations({ '@opentelemetry/instrumentation-fs': { enabled: false } }),
      ],
    });
    sdk.start();
    process.once('SIGTERM', () => {
      void sdk.shutdown();
    });
  }
  if (sentryEnabled)
    // Send what is buffered before the orchestrator's kill deadline (Railway waits ~30s after SIGTERM).
    process.once('SIGTERM', () => {
      void Sentry.close(2000);
    });
}

export interface ErrorContext {
  /** Where it happened: a queue, scheduled job or subsystem name (becomes a searchable tag). */
  source: string;
  /** Extra non-personal identifiers (job id, event id, attempt). Never phone numbers or message text. */
  extra?: Record<string, string | number | boolean | null | undefined>;
  /** Groups repeats of one failure into one issue (e.g. the scheduled job id). */
  fingerprint?: string[];
}

/**
 * Sends an error to Sentry with a source tag (no-op when SENTRY_DSN is unset). For failures that no request
 * handler sees: background jobs, queue consumers, the outbox relay, dead-lettered webhooks.
 */
export function reportError(err: unknown, ctx: ErrorContext): void {
  if (!sentryEnabled) return;
  Sentry.withScope((scope) => {
    scope.setTag('source', ctx.source);
    if (ctx.extra) scope.setExtras(ctx.extra);
    if (ctx.fingerprint) scope.setFingerprint(ctx.fingerprint);
    Sentry.captureException(err instanceof Error ? err : new Error(String(err)));
  });
}

/** True once initTelemetry configured Sentry. */
export function telemetryEnabled(): boolean {
  return sentryEnabled;
}

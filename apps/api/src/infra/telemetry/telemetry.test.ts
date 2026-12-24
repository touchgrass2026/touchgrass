import { describe, expect, it, vi } from 'vitest';

const scope = { setTag: vi.fn(), setExtras: vi.fn(), setFingerprint: vi.fn() };
const sentry = {
  init: vi.fn(),
  pinoIntegration: vi.fn(() => ({ name: 'Pino' })),
  close: vi.fn(() => Promise.resolve(true)),
  captureException: vi.fn(),
  withScope: vi.fn((fn: (s: typeof scope) => void) => {
    fn(scope);
  }),
};
const sdkStart = vi.fn();
vi.mock('@sentry/nestjs', () => sentry);
vi.mock('@opentelemetry/sdk-node', () => ({
  NodeSDK: vi.fn(function NodeSDK() {
    return { start: sdkStart, shutdown: vi.fn(() => Promise.resolve()) };
  }),
}));
vi.mock('@opentelemetry/auto-instrumentations-node', () => ({
  getNodeAutoInstrumentations: vi.fn(() => []),
}));
vi.mock('@opentelemetry/exporter-trace-otlp-http', () => ({
  OTLPTraceExporter: vi.fn(function OTLPTraceExporter() {
    return {};
  }),
}));

const { initTelemetry, reportError, telemetryEnabled } = await import('./telemetry.js');

describe('telemetry', () => {
  it('does nothing without a DSN or collector (empty values count as unset)', () => {
    initTelemetry('worker', { SENTRY_DSN: '', OTEL_EXPORTER_OTLP_ENDPOINT: ' ' });
    expect(telemetryEnabled()).toBe(false);
    reportError(new Error('x'), { source: 'test' });
    expect(sentry.init).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
    expect(sdkStart).not.toHaveBeenCalled();
  });

  it('initialises Sentry per service and reports background errors with a source tag', () => {
    initTelemetry('worker', {
      SENTRY_DSN: 'https://k@o1.ingest.sentry.io/1',
      NODE_ENV: 'production',
      APP_VERSION: '1.2.3',
      OTEL_EXPORTER_OTLP_ENDPOINT: 'http://otel:4318/',
    });
    expect(telemetryEnabled()).toBe(true);
    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: 'production',
        release: '1.2.3',
        serverName: 'touchgrass-worker',
        tracesSampleRate: 0.1,
        dataCollection: expect.objectContaining({
          userInfo: false,
          httpBodies: [],
          urlQueryParams: false,
          databaseQueryData: false,
          stackFrameVariables: false,
        }) as unknown,
        initialScope: { tags: { service: 'worker' } },
      }),
    );
    expect(sentry.pinoIntegration).toHaveBeenCalledWith({
      log: { levels: ['warn', 'error', 'fatal'] },
    });
    expect(sdkStart).toHaveBeenCalledTimes(1);

    reportError('plain string', {
      source: 'queue:scheduled',
      extra: { jobId: '1' },
      fingerprint: ['queue-dead-letter'],
    });
    expect(scope.setTag).toHaveBeenCalledWith('source', 'queue:scheduled');
    expect(scope.setExtras).toHaveBeenCalledWith({ jobId: '1' });
    expect(scope.setFingerprint).toHaveBeenCalledWith(['queue-dead-letter']);
    const sent = sentry.captureException.mock.calls[0]?.[0] as unknown;
    expect(sent).toBeInstanceOf(Error);
    expect((sent as Error).message).toBe('plain string');

    process.emit('SIGTERM');
    expect(sentry.close).toHaveBeenCalledWith(2000);
  });

  it('samples every trace outside production and falls back to the deployed commit as the release', () => {
    sentry.init.mockClear();
    initTelemetry('api', {
      SENTRY_DSN: 'https://k@o1.ingest.sentry.io/1',
      NODE_ENV: 'development',
      APP_VERSION: ' ',
      RAILWAY_GIT_COMMIT_SHA: 'abc123',
    });
    expect(sentry.init).toHaveBeenCalledWith(
      expect.objectContaining({
        tracesSampleRate: 1,
        release: 'abc123',
        environment: 'development',
      }),
    );
  });
});

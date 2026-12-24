import * as Sentry from '@sentry/react-native';
import type { AppEnvironment } from '../src/config';

type Init = {
  beforeBreadcrumb: (c: { data?: Record<string, unknown> }) => { data?: Record<string, unknown> };
};

describe('crash reporting (D-241)', () => {
  it('starts only with a DSN outside development, masks replays and strips URL queries', () => {
    const g = globalThis as { __DEV__?: boolean };
    const dev = g.__DEV__;
    g.__DEV__ = false;
    try {
      jest.isolateModules(() => {
        const { startCrashReporting } = jest.requireActual<
          typeof import('../src/lib/crash-reporting')
        >('../src/lib/crash-reporting');
        startCrashReporting({
          sentryDsn: undefined,
          appVersion: '1.0.0',
        } as unknown as AppEnvironment);
        expect(Sentry.init).not.toHaveBeenCalled();
        startCrashReporting({
          sentryDsn: 'https://k@o1.ingest.sentry.io/1',
          appVersion: '1.0.0',
        } as unknown as AppEnvironment);
      });
    } finally {
      g.__DEV__ = dev;
    }
    expect(Sentry.mobileReplayIntegration).toHaveBeenCalledWith({
      maskAllText: true,
      maskAllImages: true,
      maskAllVectors: true,
    });
    const options = (Sentry.init as jest.Mock).mock.calls[0]?.[0] as Init & Record<string, unknown>;
    expect(options).toMatchObject({
      release: 'touchgrass@1.0.0',
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 1,
      reportAccessibilityIdentifier: false,
    });
    const crumb = options.beforeBreadcrumb({
      data: { url: 'https://api.touchgrass.co.in/v1/search?q=priya' },
    });
    expect(crumb.data?.url).toBe('https://api.touchgrass.co.in/v1/search');
  });
});

import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';
import NotFound from '../app/+not-found';
import { ErrorBoundary } from '../app/_layout';
import InviteLink from '../app/invite/[code]';
import { PushRegistrar, resetPushRegistrar } from '../src/features/notifications/push-registrar';
import { ApiClient, ApiError, REQUEST_TIMEOUT_MS } from '../src/lib/api-client';
import { useAuthFlowStore } from '../src/stores/auth-flow-store';
import { useAuthStore } from '../src/stores/auth-store';
import { authResponseFixture, FakeApi, ids, meFixture } from '../test/fake-api';
import { mockRouteParams, mockRouter, renderWithProviders, resetStores } from '../test-utils';

let api: FakeApi;
beforeEach(() => {
  resetStores();
  resetPushRegistrar();
  mockRouter.replace.mockClear();
  mockRouteParams.current = {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: jest.fn() }));
  api = new FakeApi()
    .on('GET', '/v1/me', { status: 200, body: meFixture() })
    .on('POST', '/v1/me/devices', { status: 204, body: '' });
});

async function signIn() {
  await useAuthStore.getState().signIn(
    authResponseFixture({
      user: {
        id: ids.me,
        status: 'active',
        onboardingComplete: true,
        tutorialComplete: true,
        roles: [],
      },
    }) as never,
  );
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('launch hardening (D-239)', () => {
  it('a screen that throws shows a retry instead of a blank screen', async () => {
    const retry = jest.fn(() => Promise.resolve());
    await renderWithProviders(<ErrorBoundary error={new Error('boom')} retry={retry} />);
    expect(screen.getByTestId('state-error')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
  });

  it('an unknown link shows a friendly page with a way back', async () => {
    await renderWithProviders(<NotFound />);
    expect(screen.getByText("That link doesn't go anywhere")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Go to the app' }));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  it('an invite link fills in the code for sign-up, and opens Explore once signed in', async () => {
    await act(async () => {
      await useAuthStore.getState().signOut();
    });
    mockRouteParams.current = { code: 'grass-2026' };
    await renderWithProviders(<InviteLink />, { fetchFn: api.fetch });
    expect(screen.getByTestId('redirect')).toHaveTextContent('/');
    await waitFor(() => {
      expect(useAuthFlowStore.getState().inviteCode).toBe('GRASS-2026');
    });
    await signIn();
    await renderWithProviders(<InviteLink />, { fetchFn: api.fetch });
    expect(screen.getAllByTestId('redirect').at(-1)).toHaveTextContent('/discover');
  });

  it('registers the push token after sign-in when notifications are allowed, once per token', async () => {
    await signIn();
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: true } as never);
    const listeners: ((s: string) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, fn) => {
      listeners.push(fn as (s: string) => void);
      return { remove: jest.fn() };
    });
    await renderWithProviders(<PushRegistrar />, { fetchFn: api.fetch });
    await waitFor(() => {
      expect(api.callsTo('POST', '/v1/me/devices')).toHaveLength(1);
    });
    expect(api.callsTo('POST', '/v1/me/devices')[0]?.body).toEqual({
      expoPushToken: 'ExponentPushToken[test-token]',
      platform: 'ios',
    });
    // Coming back to the app with the same token sends nothing new.
    await act(async () => {
      listeners.forEach((fn) => {
        fn('active');
      });
      await Promise.resolve();
    });
    expect(api.callsTo('POST', '/v1/me/devices')).toHaveLength(1);
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue({ granted: false } as never);
  });

  it('never asks for permission itself: without it, nothing is registered', async () => {
    await signIn();
    await renderWithProviders(<PushRegistrar />, { fetchFn: api.fetch });
    await act(async () => {
      await Promise.resolve();
    });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(api.callsTo('POST', '/v1/me/devices')).toHaveLength(0);
  });

  it('a request that never answers fails as a network error after the timeout', async () => {
    jest.useFakeTimers();
    const hanging: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new Error('Aborted'));
        });
      });
    const client = new ApiClient({
      baseUrl: 'https://api.test',
      appVersion: '1.0.0',
      fetchFn: hanging,
    });
    const pending = client.request('/v1/me', meFixture as never);
    jest.advanceTimersByTime(REQUEST_TIMEOUT_MS + 1);
    await expect(pending).rejects.toMatchObject({ code: 'NETWORK' });
    await expect(pending).rejects.toBeInstanceOf(ApiError);
    jest.useRealTimers();
  });
});

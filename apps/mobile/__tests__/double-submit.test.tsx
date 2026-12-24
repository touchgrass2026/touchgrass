import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { EventComment } from '@touchgrass/shared';
import { Alert, type AlertButton } from 'react-native';
import SafetyScreen from '../app/(app)/safety/index';
import SessionsScreen from '../app/(app)/settings/sessions';
import { EventComments } from '../components/EventComments';
import { IconButton } from '../components/ui';
import { useAuthStore } from '../src/stores/auth-store';
import { authResponseFixture, FakeApi, ids } from '../test/fake-api';
import { renderWithProviders, resetStores } from '../test-utils';

/**
 * Angry-user and loading-state checks (qaskills angry-user-simulator / loading-state-tester): a second tap
 * while a request is in flight must not send it again, the in-flight control says it is busy, and a
 * failure stays on screen with a way to retry.
 */

const EVENT_ID = '0192f3a4-5b6c-7d8e-9f01-00000000e001';
const COMMENT = '0192f3a4-5b6c-7d8e-9f01-0000000c0d01';

let api: FakeApi;
let alertSpy: jest.SpyInstance;

/** A response the test releases by hand, so the request stays in flight meanwhile. */
function held(): {
  respond: () => Promise<{ status: number; body?: unknown }>;
  release: (r: { status: number; body?: unknown }) => void;
} {
  let release: (r: { status: number; body?: unknown }) => void = () => undefined;
  const promise = new Promise<{ status: number; body?: unknown }>((resolve) => {
    release = resolve;
  });
  return { respond: () => promise, release };
}

function pressAlert(label: string): void {
  const buttons = (alertSpy.mock.calls.at(-1)?.[2] ?? []) as AlertButton[];
  const button = buttons.find((b) => b.text === label);
  if (!button?.onPress) throw new Error(`No alert button ${label}`);
  button.onPress();
}

beforeEach(async () => {
  resetStores();
  api = new FakeApi();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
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
});

afterEach(() => {
  alertSpy.mockRestore();
});

describe('IconButton', () => {
  it('is not pressable and reads as busy while its request is in flight', async () => {
    const onPress = jest.fn();
    await renderWithProviders(
      <IconButton icon="x" label="Delete" onPress={onPress} busy testID="b" />,
    );
    const button = screen.getByRole('button', { name: 'Delete' });
    expect(button).toBeDisabled();
    expect(button).toBeBusy();
    await fireEvent.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});

describe('double taps send one request', () => {
  it('sessions: a second "Log out device" tap while the first is in flight does nothing', async () => {
    const pending = held();
    api
      .on('GET', '/v1/me/sessions', {
        status: 200,
        body: {
          items: [
            {
              id: ids.otherSession,
              deviceName: 'iPhone',
              platform: 'ios',
              appVersion: '0.1.0',
              createdAt: '2026-10-29T00:00:00.000Z',
              lastUsedAt: '2026-10-30T00:00:00.000Z',
              current: false,
            },
          ],
        },
      })
      .on('DELETE', `/v1/me/sessions/${ids.otherSession}`, pending.respond);
    await renderWithProviders(<SessionsScreen />, { fetchFn: api.fetch });
    const button = await screen.findByRole('button', { name: 'Log out device' });
    await fireEvent.press(button);
    await waitFor(() => expect(button).toBeBusy());
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(api.callsTo('DELETE', `/v1/me/sessions/${ids.otherSession}`)).toHaveLength(1);
    await act(async () => {
      pending.release({ status: 204 });
      await Promise.resolve();
    });
    await waitFor(() => expect(button).not.toBeBusy());
  });

  it('comments: delete asks first, then sends once; a failure is reported, not swallowed', async () => {
    const comment: EventComment = {
      id: COMMENT,
      body: 'See you there',
      createdAt: '2026-11-01T10:00:00.000Z',
      author: {
        id: ids.me,
        displayName: 'Asha',
        photo: null,
        verified: true,
        mutualFriendCount: 0,
      },
      mine: true,
      fromHost: false,
      held: false,
      canDelete: true,
    };
    const pending = held();
    api
      .on('GET', `/v1/events/${EVENT_ID}/comments`, {
        status: 200,
        body: { items: [comment], nextCursor: null, canComment: true },
      })
      .on('DELETE', `/v1/comments/${COMMENT}`, pending.respond);
    await renderWithProviders(<EventComments eventId={EVENT_ID} />, { fetchFn: api.fetch });
    const del = await screen.findByTestId(`comment-delete-${COMMENT}`);

    // Cancel keeps the comment and sends nothing.
    await fireEvent.press(del);
    const choices = (alertSpy.mock.calls.at(-1)?.[2] ?? []) as AlertButton[];
    expect(choices.map((b) => [b.text, b.style])).toEqual([
      ['Cancel', 'cancel'],
      ['Delete', 'destructive'],
    ]);
    expect(api.callsTo('DELETE', `/v1/comments/${COMMENT}`)).toHaveLength(0);

    await fireEvent.press(del);
    await act(async () => {
      pressAlert('Delete');
      await Promise.resolve();
    });
    await waitFor(() => expect(del).toBeBusy());
    const shown = alertSpy.mock.calls.length;
    await fireEvent.press(del);
    // Busy: the second tap neither asks again nor sends again.
    expect(alertSpy.mock.calls).toHaveLength(shown);
    expect(api.callsTo('DELETE', `/v1/comments/${COMMENT}`)).toHaveLength(1);

    await act(async () => {
      pending.release({ status: 500, body: { error: { code: 'INTERNAL', message: 'x' } } });
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(alertSpy).toHaveBeenLastCalledWith('That didn’t work', expect.any(String)),
    );
    expect(screen.getByText('See you there')).toBeOnTheScreen();
  });
});

describe('Safety centre: the late-plan setting', () => {
  const baseRoutes = (): FakeApi =>
    api
      .on('GET', '/v1/verification', {
        status: 200,
        body: {
          status: 'none',
          verified: false,
          challenge: null,
          submittedAt: null,
          rejectReason: null,
          attemptsLeftToday: 3,
        },
      })
      .on('GET', '/v1/safety/live', { status: 200, body: { share: null } });

  it('says when it could not be loaded and loads it again on retry', async () => {
    let fail = true;
    baseRoutes().on('GET', '/v1/safety/settings', () =>
      fail
        ? { status: 500, body: { error: { code: 'INTERNAL', message: 'x' } } }
        : { status: 200, body: { gotHomeCheck: false } },
    );
    await renderWithProviders(<SafetyScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('safety-got-home-error')).toBeOnTheScreen();
    // Emergency numbers never wait on the network.
    expect(screen.getByTestId('helpline-police')).toBeOnTheScreen();
    expect(screen.getByTestId('safety-got-home-setting')).toBeDisabled();
    fail = false;
    await fireEvent.press(screen.getByTestId('safety-got-home-retry'));
    await waitFor(() => expect(screen.queryByTestId('safety-got-home-error')).toBeNull());
    const toggle = screen.getByTestId('safety-got-home-setting');
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).not.toBeChecked();
  });

  it('says when a change did not save, and the switch goes back', async () => {
    baseRoutes()
      .on('GET', '/v1/safety/settings', { status: 200, body: { gotHomeCheck: true } })
      .on('PATCH', '/v1/safety/settings', {
        status: 500,
        body: { error: { code: 'INTERNAL', message: 'x' } },
      });
    await renderWithProviders(<SafetyScreen />, { fetchFn: api.fetch });
    const toggle = await screen.findByTestId('safety-got-home-setting');
    await waitFor(() => expect(toggle).toBeEnabled());
    await fireEvent(toggle, 'valueChange', false);
    expect(await screen.findByTestId('safety-got-home-error')).toBeOnTheScreen();
    expect(screen.queryByTestId('safety-got-home-retry')).toBeNull();
    await waitFor(() => expect(toggle).toBeChecked());
  });
});

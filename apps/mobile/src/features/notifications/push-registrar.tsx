import * as Notifications from 'expo-notifications';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { readAppEnvironment } from '../../config';
import { useRegisterDevice } from '../me/api';

// A push that arrives while the app is open still shows as a banner (without sound), like it would outside.
Notifications.setNotificationHandler({
  handleNotification: () =>
    Promise.resolve({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
});

/** The token sent last, so coming back to the app re-sends it only when it changed or a day has passed. */
let lastSent: { token: string; at: number } | null = null;
const RESEND_MS = 24 * 3_600_000;

export function resetPushRegistrar(): void {
  lastSent = null;
}

/**
 * Keeps this phone's push token registered for the signed-in person (D-239). Onboarding asks for permission;
 * this covers signing in again on a new phone, a reinstall, and the token rotating. It never asks for
 * permission itself, so nobody sees a prompt outside the onboarding explainer.
 */
export function PushRegistrar() {
  const { mutate } = useRegisterDevice();
  useEffect(() => {
    let active = true;
    const sync = async () => {
      const projectId = readAppEnvironment().eas?.projectId;
      if (!projectId) return;
      const { granted } = await Notifications.getPermissionsAsync();
      if (!granted || !active) return;
      const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
      const now = Date.now();
      if (lastSent && lastSent.token === data && now - lastSent.at < RESEND_MS) return;
      lastSent = { token: data, at: now };
      mutate(
        { expoPushToken: data, platform: Platform.OS === 'ios' ? 'ios' : 'android' },
        {
          onError: () => {
            lastSent = null;
          },
        },
      );
    };
    const run = () => {
      sync().catch(() => undefined);
    };
    run();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') run();
    });
    const rotated = Notifications.addPushTokenListener(() => {
      lastSent = null;
      run();
    });
    return () => {
      active = false;
      appState.remove();
      rotated.remove();
    };
  }, [mutate]);
  return null;
}

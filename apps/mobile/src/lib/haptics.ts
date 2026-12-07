import * as Haptics from 'expo-haptics';
import { hasNativeModule } from './native-modules';

/**
 * Haptics, kept for the few moments that matter (D-233, Apple HIG "reserve haptics for significant moments"):
 * a seat confirmed (Pull up), a check-in that worked, confirming something destructive, and the pull-to-refresh
 * threshold. Nothing else buzzes.
 *
 * Over-the-air updates reach app builds made before expo-haptics was added (runtimeVersion follows the app
 * version), so it only buzzes when the build has the native module; otherwise this does nothing.
 */
const available = (): boolean => hasNativeModule('ExpoHaptics');

function run(fn: (h: typeof Haptics) => Promise<void>): void {
  if (!available()) return;
  void fn(Haptics).catch(() => undefined);
}

export const haptics = {
  /** Pull up went through: a light tap. */
  pulledUp(): void {
    run((h) => h.impactAsync(h.ImpactFeedbackStyle.Light));
  },
  /** Checked in at the plan. */
  checkedIn(): void {
    run((h) => h.notificationAsync(h.NotificationFeedbackType.Success));
  },
  /** A pull-down crossed the refresh threshold. */
  refresh(): void {
    run((h) => h.impactAsync(h.ImpactFeedbackStyle.Light));
  },
  /** A destructive action was confirmed (leave a plan, cancel it, delete). */
  destructive(): void {
    run((h) => h.notificationAsync(h.NotificationFeedbackType.Warning));
  },
};

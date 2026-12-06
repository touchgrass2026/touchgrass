import * as Haptics from 'expo-haptics';

/**
 * Haptics, kept for the few moments that matter (D-233, Apple HIG "reserve haptics for significant moments"):
 * a seat confirmed (Pull up), a check-in that worked, confirming something destructive, and the pull-to-refresh
 * threshold. Nothing else buzzes. A phone without a haptic engine (or the web) simply does nothing.
 */
export const haptics = {
  /** Pull up went through: a light tap. */
  pulledUp(): void {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  },
  /** Checked in at the plan. */
  checkedIn(): void {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  },
  /** A pull-down crossed the refresh threshold. */
  refresh(): void {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  },
  /** A destructive action was confirmed (leave a plan, cancel it, delete). */
  destructive(): void {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
  },
};

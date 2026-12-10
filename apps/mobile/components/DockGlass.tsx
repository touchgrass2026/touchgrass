import type * as ExpoBlur from 'expo-blur';
import { type ComponentRef, type ReactNode, useCallback, useMemo, type RefObject } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { create } from 'zustand';
import { hasNativeView } from '../src/lib/native-modules';
import { useTheme } from '../src/theme/theme';

/**
 * The dock's glass (D-233, D-234, D-235). expo-blur 58 blurs differently per platform:
 *
 * - iOS: the BlurView blurs whatever is behind it on its own.
 * - Android: the BlurView only blurs the content of a `BlurTargetView` it is given as `blurTarget`, and that
 *   target must not contain the BlurView itself. The tab navigator renders the dock beside the scenes, so each
 *   tab scene is wrapped in its own target (`DockBlurTarget`, through the navigator's `screenLayout`) and the
 *   dock points its BlurView at the focused tab's target.
 *
 * Over-the-air updates reach store builds made before expo-blur was added, where rendering its views would crash,
 * so each platform checks the native views it needs first, and the module is loaded on first use only.
 */
export type DockBlurMode = 'ios' | 'android' | null;

export function dockBlurMode(): DockBlurMode {
  if (!hasNativeView('ExpoBlur', 'ExpoBlurView')) return null;
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android' && hasNativeView('ExpoBlur', 'ExpoBlurTargetView'))
    return 'android';
  return null;
}

let blurModule: typeof ExpoBlur | null = null;
function expoBlur(): typeof ExpoBlur {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- native views checked by callers, loaded lazily
  blurModule ??= require('expo-blur') as typeof ExpoBlur;
  return blurModule;
}

type TargetNode = ComponentRef<typeof View>;

/** Each mounted tab scene's blur target, by route key (Android only). */
interface DockBlurTargetsState {
  nodes: Readonly<Record<string, TargetNode>>;
  register: (routeKey: string, node: TargetNode | null) => void;
}

export const useDockBlurTargets = create<DockBlurTargetsState>((set) => ({
  nodes: {},
  register: (routeKey, node) => {
    set((s) => {
      if (node) {
        return s.nodes[routeKey] === node ? s : { nodes: { ...s.nodes, [routeKey]: node } };
      }
      if (!(routeKey in s.nodes)) return s;
      const { [routeKey]: _gone, ...rest } = s.nodes;
      return { nodes: rest };
    });
  },
}));

/**
 * Wraps one tab scene in the BlurTargetView the dock blurs on Android. Only rendered when `dockBlurMode()` is
 * `'android'`; otherwise the scene renders as before, without a wrapper. The page colour fills it so the glass
 * never samples a transparent hole.
 */
export function DockBlurTarget({ routeKey, children }: { routeKey: string; children: ReactNode }) {
  const theme = useTheme();
  const register = useDockBlurTargets((s) => s.register);
  const ref = useCallback(
    (node: TargetNode | null) => {
      register(routeKey, node);
    },
    [register, routeKey],
  );
  const { BlurTargetView } = expoBlur();
  return (
    <BlurTargetView
      ref={ref}
      collapsable={false}
      style={[styles.fill, { backgroundColor: theme.colors.background }]}
      testID="dock-blur-target"
    >
      {children}
    </BlurTargetView>
  );
}

/**
 * The dock's glass: the blur (when the build has it) under the 86 % `chrome` tint that keeps labels legible
 * (D-233). On Android the blur waits for the focused tab's target; until then (and on builds without the views)
 * the tint alone draws the dock, as before.
 */
export function DockBackdrop({ focusedRouteKey }: { focusedRouteKey: string | undefined }) {
  const theme = useTheme();
  const mode = dockBlurMode();
  const node = useDockBlurTargets((s) =>
    mode === 'android' && focusedRouteKey !== undefined ? (s.nodes[focusedRouteKey] ?? null) : null,
  );
  // A new object per target, so expo-blur's BlurView sees `blurTarget.current` change and re-points the blur.
  const blurTarget = useMemo<RefObject<TargetNode | null> | null>(
    () => (node ? { current: node } : null),
    [node],
  );
  const BlurView = mode === 'ios' || blurTarget ? expoBlur().BlurView : null;
  return (
    <>
      {BlurView ? (
        <BlurView
          intensity={40}
          tint={theme.scheme === 'dark' ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
          testID="dock-blur"
          // Android 12+ only (RenderEffect on the GPU); older Android keeps the tint (D-235).
          {...(blurTarget ? { blurTarget, blurMethod: 'dimezisBlurViewSdk31Plus' as const } : {})}
        />
      ) : null}
      <View
        style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.chrome }]}
        accessible={false}
        importantForAccessibility="no"
        testID="dock-tint"
      />
    </>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

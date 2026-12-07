import { motion, PRESS } from '@touchgrass/shared';
import { type ReactNode, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  type GestureResponderEvent,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../src/theme/theme';

/**
 * Motion for the app (D-154). Built on React Native's `Animated` with the native driver: smooth on the UI
 * thread, works in Expo Go and in tests, no extra native module. Every helper turns itself off when the
 * phone's Reduce Motion setting is on (`theme.reduceMotion`): things simply appear in their final state.
 */

const easeOut = Easing.out((t: number) => Easing.cubic(t));
const easeInOut = Easing.inOut((t: number) => Easing.quad(t));
const pressEase = Easing.bezier(0.2, 0, 0, 1);

/** A Pressable whose style can hold animated values (springy press feedback). */
export const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type PressHandler = ((e: GestureResponderEvent) => void) | null | undefined;

/**
 * Press feedback for custom pressables (D-233): dims to 0.88 and shrinks to `to` over 110 ms with an ease-out,
 * no bounce. With Reduce Motion the control only dims.
 */
export function usePressScale(
  to: number = PRESS.scale,
  handlers: { onPressIn?: PressHandler; onPressOut?: PressHandler } = {},
) {
  const theme = useTheme();
  const progress = useRef(new Animated.Value(0)).current;
  const go = (value: number): void => {
    if (theme.reduceMotion) {
      progress.setValue(value);
      return;
    }
    Animated.timing(progress, {
      toValue: value,
      duration: motion.press,
      easing: pressEase,
      useNativeDriver: true,
    }).start();
  };
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [1, PRESS.opacity] });
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [1, to] });
  return {
    scaleStyle: theme.reduceMotion ? { opacity } : { opacity, transform: [{ scale }] },
    onPressIn: (e: GestureResponderEvent) => {
      go(1);
      handlers.onPressIn?.(e);
    },
    onPressOut: (e: GestureResponderEvent) => {
      go(0);
      handlers.onPressOut?.(e);
    },
  };
}

/**
 * Fades in when it first appears (lists stagger it with `delay`). Opacity only by default, 240 ms (D-233: no
 * fade-up); pass `distance` for the rare element that should rise.
 */
export function FadeIn({
  children,
  delay = 0,
  distance = 0,
  style,
  testID,
}: {
  children: ReactNode;
  delay?: number;
  distance?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useTheme();
  const progress = useRef(new Animated.Value(theme.reduceMotion ? 1 : 0)).current;
  useEffect(() => {
    if (theme.reduceMotion) {
      progress.setValue(1);
      return undefined;
    }
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: motion.normal,
      delay,
      easing: easeOut,
      useNativeDriver: true,
    });
    anim.start();
    return () => {
      anim.stop();
    };
  }, [progress, delay, theme.reduceMotion]);
  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Where the card-to-plan cover starts (D-234): a little smaller, as if the tapped card's photo is growing. */
export const COVER_ENTER_SCALE = 0.94;

/**
 * The card-to-plan transition on the plan's cover (D-234): when `play` is true on first render, the cover fades
 * in and settles from `COVER_ENTER_SCALE` to full size over 240 ms (ease-out, no overshoot) while the screen
 * cross-fades. Reduce Motion keeps only the fade. Shared-element transitions were not used: Reanimated 4.7 keeps
 * them behind an experimental static flag.
 */
export function CoverEnter({
  play,
  children,
  style,
  testID,
}: {
  play: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useTheme();
  // Decided once: a cover that is already showing never replays.
  const playing = useRef(play).current;
  const progress = useRef(new Animated.Value(playing ? 0 : 1)).current;
  useEffect(() => {
    if (!playing) return undefined;
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: motion.normal,
      easing: pressEase,
      useNativeDriver: true,
    });
    anim.start();
    return () => {
      anim.stop();
      progress.setValue(1);
    };
  }, [playing, progress]);
  const scale = progress.interpolate({ inputRange: [0, 1], outputRange: [COVER_ENTER_SCALE, 1] });
  const opacity = progress.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] });
  return (
    <Animated.View
      testID={testID}
      style={[style, theme.reduceMotion ? { opacity } : { opacity, transform: [{ scale }] }]}
    >
      {children}
    </Animated.View>
  );
}

/** Stagger for list items: the first few cascade in, later ones (scrolled to) appear without waiting. */
export function staggerDelay(index: number, step = 60, max = 6): number {
  return index < max ? index * step : 0;
}

/** A quick "pop" (grow and settle, barely any overshoot) whenever `trigger` changes: likes, pulling up, ping sent. */
export function Pop({
  trigger,
  when = true,
  children,
  style,
}: {
  trigger: unknown;
  /** Only pop on changes where this is true (e.g. a tab becoming selected, not deselected). */
  when?: boolean;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (theme.reduceMotion || !when) return;
    scale.setValue(0.8);
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 20,
      bounciness: 4,
    }).start();
    // Only a change of `trigger` replays the pop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger]);
  return <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>;
}

/** A soft breathing loop for "live" things (Free now, the Plot button glow). Still with Reduce Motion. */
export function Pulse({
  children,
  style,
  min = 0.55,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  min?: number;
}) {
  const theme = useTheme();
  const value = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (theme.reduceMotion) {
      value.setValue(1);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(value, {
          toValue: min,
          duration: motion.signalPulse / 2,
          easing: easeInOut,
          useNativeDriver: true,
        }),
        Animated.timing(value, {
          toValue: 1,
          duration: motion.signalPulse / 2,
          easing: easeInOut,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [value, min, theme.reduceMotion]);
  return <Animated.View style={[style, { opacity: value }]}>{children}</Animated.View>;
}

/**
 * Placeholder block in the raised surface while content loads (instead of a lone spinner), breathing slowly
 * (D-233: no shimmer). Shape it like the content it stands in for.
 */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return (
    <Pulse min={0.6}>
      <Animated.View
        style={[
          { backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radii.md },
          style,
        ]}
      />
    </Pulse>
  );
}

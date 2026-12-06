import { motion, PRESS } from '@touchgrass/shared';
import { useRef, useState } from 'react';
import {
  Animated,
  Easing,
  type GestureResponderEvent,
  Pressable as RNPressable,
  type PressableProps,
  type PressableStateCallbackType,
  StyleSheet,
} from 'react-native';
import { useTheme } from '../../src/theme/theme';

const AnimatedRNPressable = Animated.createAnimatedComponent(RNPressable);
const easeOut = Easing.bezier(0.2, 0, 0, 1);

/**
 * React Native's Pressable with press feedback built in (D-202, D-233): while held the control dims to 0.88 and
 * shrinks to 0.97 over 110 ms, and springs back the same way. The scale is a transform, so the layout never
 * moves. With Reduce Motion on only the dimming is left. A disabled control stays as styled.
 * Use this instead of importing Pressable from react-native.
 */
export function Pressable({ style, disabled, onPressIn, onPressOut, ...rest }: PressableProps) {
  const theme = useTheme();
  const [pressed, setPressed] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;
  const animate = (to: number): void => {
    if (theme.reduceMotion) return;
    Animated.timing(scale, {
      toValue: to,
      duration: motion.press,
      easing: easeOut,
      useNativeDriver: true,
    }).start();
  };
  const state = { pressed, hovered: false } as unknown as PressableStateCallbackType;
  const own = typeof style === 'function' ? style(state) : style;
  // A caller's own transform wins; the press scale is only added where there is none.
  const hasTransform = StyleSheet.flatten(own)?.transform !== undefined;
  return (
    <AnimatedRNPressable
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        animate(PRESS.scale);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        animate(1);
        onPressOut?.(e);
      }}
      style={[
        own,
        pressed && !disabled ? styles.pressed : null,
        hasTransform || theme.reduceMotion ? null : { transform: [{ scale }] },
      ]}
      {...rest}
    />
  );
}

const styles = StyleSheet.create({ pressed: { opacity: PRESS.opacity } });

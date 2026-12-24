import type { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '../../src/theme/theme';
import { AnimatedPressable, usePressScale } from './motion';
import { Text } from './Text';

/** Round glass button for header actions (bell, profile). Always 44pt; the label is what screen readers hear. */
export function IconButton({
  icon,
  label,
  onPress,
  testID,
  bare = false,
  disabled = false,
  busy = false,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  testID?: string;
  /** No circle: a plain icon in a 44 pt target, like the navigation header's back arrow (D-231). */
  bare?: boolean;
  /** Not pressable (dimmed); screen readers hear "dimmed". */
  disabled?: boolean;
  /** A request it started is in flight: not pressable again until it settles (no double submits). */
  busy?: boolean;
}) {
  const theme = useTheme();
  const press = usePressScale(0.94);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      testID={testID}
      hitSlop={4}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[
        styles.base,
        {
          width: theme.minTouchTarget,
          height: theme.minTouchTarget,
          borderRadius: theme.minTouchTarget / 2,
          backgroundColor: bare ? 'transparent' : theme.colors.surfaceRaised,
          borderColor: bare ? 'transparent' : theme.colors.hairline,
        },
        disabled || busy ? styles.disabled : null,
        press.scaleStyle,
      ]}
    >
      {typeof icon === 'string' ? (
        <Text importantForAccessibility="no" style={styles.emoji}>
          {icon}
        </Text>
      ) : (
        icon
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, overflow: 'hidden' },
  emoji: { fontSize: 18 },
  disabled: { opacity: 0.5 },
});

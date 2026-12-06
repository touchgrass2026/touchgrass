import {
  ActivityIndicator,
  type PressableProps,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../src/theme/theme';
import { Icon, type GlyphIcon } from './Icon';
import { AnimatedPressable, usePressScale } from './motion';
import { Text } from './Text';

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  /**
   * The hierarchy (D-231, D-233): `primary` (lime) is the one main action on a screen, never two side by side;
   * `secondary` the off-white fill with dark ink (the next most important action); `tertiary` (and its older
   * name `ghost`) the raised surface with ink, for everything else; `quiet` a text button for the least
   * important actions (Can't make it, Report); `danger` only for a destructive confirmation.
   */
  variant?: 'primary' | 'secondary' | 'tertiary' | 'ghost' | 'quiet' | 'danger';
  /** A leading glyph. */
  icon?: GlyphIcon;
  loading?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  selected?: boolean;
}

/** 44pt minimum touch target, explicit a11y role/state, busy state while loading. */
export function Button({
  label,
  variant = 'primary',
  icon,
  loading = false,
  disabled,
  selected,
  style,
  accessibilityHint,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const variants = {
    primary: { bg: theme.colors.primary, fg: theme.colors.onPrimary, border: theme.colors.primary },
    secondary: {
      bg: theme.colors.secondaryFill,
      fg: theme.colors.onSecondary,
      border: theme.colors.secondaryFill,
    },
    tertiary: {
      bg: theme.colors.surfaceRaised,
      fg: theme.colors.text,
      border: theme.colors.hairline,
    },
    ghost: { bg: theme.colors.surfaceRaised, fg: theme.colors.text, border: theme.colors.hairline },
    quiet: { bg: 'transparent', fg: theme.colors.text, border: 'transparent' },
    danger: { bg: theme.colors.danger, fg: theme.colors.onDanger, border: theme.colors.danger },
  };
  const isDisabled = disabled === true || loading;
  // Disabled filled buttons go neutral instead of a murky, faded lime (D-231); a loading one keeps its colour.
  const greyedOut =
    disabled === true && !loading && (variant === 'primary' || variant === 'danger');
  const palette = greyedOut
    ? { bg: theme.colors.surfaceRaised, fg: theme.colors.textFaint, border: theme.colors.hairline }
    : variants[variant];
  const press = usePressScale(undefined, {
    onPressIn: rest.onPressIn,
    onPressOut: rest.onPressOut,
  });
  const light = variant === 'quiet';

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading, selected }}
      disabled={isDisabled}
      hitSlop={4}
      style={[
        styles.base,
        {
          minHeight: light ? theme.minTouchTarget : PROMINENT_HEIGHT,
          minWidth: theme.minTouchTarget,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          // Buttons are rounded rectangles, set apart from chips and pills (D-231).
          borderRadius: theme.radii.md,
          paddingHorizontal: variant === 'quiet' ? 8 : 18,
        },
        isDisabled && !greyedOut ? styles.disabled : null,
        style,
        press.scaleStyle,
      ]}
      {...rest}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
    >
      {loading ? (
        <ActivityIndicator
          color={palette.fg}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
      ) : (
        <>
          {icon ? <Icon icon={icon} size={17} color={palette.fg} /> : null}
          <Text
            variant="label"
            style={{
              color: palette.fg,
              textAlign: 'center',
              fontWeight: variant === 'quiet' ? '500' : '600',
              textDecorationLine: variant === 'quiet' ? 'underline' : 'none',
            }}
          >
            {label}
          </Text>
        </>
      )}
    </AnimatedPressable>
  );
}

/** Filled buttons are a little taller than the 44 pt minimum: calmer, easier to hit (D-151, D-233). */
const PROMINENT_HEIGHT = 48;

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderWidth: 1,
  },
  disabled: { opacity: 0.5 },
});

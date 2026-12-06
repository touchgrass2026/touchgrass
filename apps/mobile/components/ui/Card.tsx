import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '../../src/theme/theme';

/** A flat card (D-233): the surface one step up from the page, with a translucent 1 px hairline, no shadow. */
export function Card({
  children,
  style,
  testID,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View
      testID={testID}
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.hairline,
          borderRadius: theme.radii.lg,
          padding: CARD_PADDING,
          gap: theme.spacing.md,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

const CARD_PADDING = 16;
// A hairline edge instead of a shadow: lighter surface plus a faint line shows elevation on dark (D-233).
const styles = StyleSheet.create({
  card: { borderWidth: 1, overflow: 'hidden' },
});

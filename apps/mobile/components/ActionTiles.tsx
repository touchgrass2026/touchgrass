import { StyleSheet, View } from 'react-native';
import { useTheme } from '../src/theme/theme';
import { Button, type GlyphIcon, Icon, Pressable, Text } from './ui';

export interface ActionTile {
  key: string;
  label: string;
  icon: GlyphIcon;
  onPress: () => void;
  /** Spoken instead of the short visible label when it needs more words. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

/**
 * A plan's secondary actions as one even row of small tiles, icon over a short label (D-231): Share, Share as a
 * story, Invite. Grouped and quiet, so they never compete with Pull up, and never a wall of identical pills.
 */
export function ActionTiles({ actions, testID }: { actions: ActionTile[]; testID?: string }) {
  const theme = useTheme();
  if (actions.length === 0) return null;
  const [only] = actions;
  // A row of one is just a button: a lone wide tile reads as a mistake.
  if (actions.length === 1 && only)
    return (
      <Button
        label={only.label}
        accessibilityLabel={only.accessibilityLabel ?? only.label}
        accessibilityHint={only.accessibilityHint}
        variant="secondary"
        icon={only.icon}
        onPress={only.onPress}
        style={styles.single}
        testID={only.testID}
      />
    );
  return (
    <View style={styles.row} testID={testID}>
      {actions.map((a) => (
        <Pressable
          key={a.key}
          accessibilityRole="button"
          accessibilityLabel={a.accessibilityLabel ?? a.label}
          accessibilityHint={a.accessibilityHint}
          onPress={a.onPress}
          testID={a.testID}
          style={[
            styles.tile,
            {
              minHeight: theme.minTouchTarget + 16,
              backgroundColor: theme.colors.surfaceAlt,
              borderColor: theme.colors.border,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Icon icon={a.icon} size={20} color={theme.colors.text} />
          <Text variant="caption" numberOfLines={2} style={styles.label}>
            {a.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  tile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: { textAlign: 'center', fontWeight: '600' },
  single: { alignSelf: 'flex-start' },
});

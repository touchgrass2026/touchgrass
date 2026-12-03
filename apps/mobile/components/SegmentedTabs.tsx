import { StyleSheet, View } from 'react-native';
import { useTheme } from '../src/theme/theme';
import { Text, Pressable } from './ui';

export interface SegmentedTabsProps<K extends string> {
  tabs: { key: K; label: string; badge?: number }[];
  value: K;
  onChange: (key: K) => void;
  /** testID of each segment is `${testIDPrefix}-${key}` (default "tab"). */
  testIDPrefix?: string;
}

/**
 * A segmented control: one track, equal-width segments, the selected one filled (D-197). Replaces the loose
 * pills that wrapped onto uneven lines. Since D-231 it is a 12 pt rounded rectangle with 8 pt segments, and the
 * selected segment is neutral ink, not lime. Labels shrink to fit one line; counts sit in a small badge.
 * Accessible as a tab list. Use it only for real views of one screen (tabs), not for filters.
 */
export function SegmentedTabs<K extends string>({
  tabs,
  value,
  onChange,
  testIDPrefix = 'tab',
}: SegmentedTabsProps<K>) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.track,
        {
          backgroundColor: theme.colors.surfaceAlt,
          borderColor: theme.colors.border,
          borderRadius: theme.radii.md,
        },
      ]}
    >
      {tabs.map((tab) => {
        const selected = tab.key === value;
        const label = tab.badge ? `${tab.label} (${String(tab.badge)})` : tab.label;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => {
              onChange(tab.key);
            }}
            style={[
              styles.segment,
              {
                minHeight: theme.minTouchTarget,
                borderRadius: theme.radii.sm,
                backgroundColor: selected ? theme.colors.selected : 'transparent',
              },
            ]}
            testID={`${testIDPrefix}-${tab.key}`}
          >
            <Text
              variant="label"
              // One line, shrinking to fit (Android only shrinks single-line text; two lines broke words
              // like "Request-s").
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              maxFontSizeMultiplier={1.3}
              style={[
                styles.label,
                {
                  color: selected ? theme.colors.onSelected : theme.colors.text,
                  fontWeight: selected ? '600' : '500',
                },
              ]}
            >
              {tab.label}
            </Text>
            {tab.badge ? (
              <View style={[styles.badge, { backgroundColor: theme.colors.badge }]}>
                <Text
                  variant="caption"
                  style={{
                    color: theme.colors.onBadge,
                    fontWeight: '700',
                  }}
                >
                  {tab.badge > 99 ? '99+' : String(tab.badge)}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: 4, gap: 4, borderWidth: StyleSheet.hairlineWidth },
  // Segments size to their label (a long "Requests" with its count gets the room), then share what is left.
  segment: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  label: { textAlign: 'center', flexShrink: 1 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';
import { localized, useInterests, useVibeTags } from '../../src/features/catalog/api';
import {
  type ActiveFilter,
  activeFilters,
  type DiscoverFilters,
  DISTANCES,
  withoutFilter,
} from '../../src/features/discovery/filters';
import { useTheme } from '../../src/theme/theme';
import { X } from '../icons';
import { CHIP_HEIGHT, Icon, Pressable, Text } from '../ui';

/**
 * The filters set in the sheet, as small removable chips under the Explore chips (D-231), with one "Clear" link.
 * Each chip is a button that removes that filter; nothing shows when no filter is set.
 */
export function ActiveFilters({
  filters,
  onChange,
  onClear,
}: {
  filters: DiscoverFilters;
  onChange: (next: DiscoverFilters) => void;
  onClear: () => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const interests = useInterests();
  const vibes = useVibeTags();
  const active = activeFilters(filters);
  if (active.length === 0) return null;
  const label = (a: ActiveFilter): string => {
    switch (a.kind) {
      case 'toggle':
        return t(`discover.${a.key}`);
      case 'distance':
        return t(`discover.distance_${a.key}`, {
          km: DISTANCES.find((d) => d.key === a.key)?.km ?? 0,
        });
      case 'category': {
        const c = interests.data?.items.find((i) => i.id === a.id);
        return c ? localized(c.name, i18n.language) : t('discover.category');
      }
      case 'vibe': {
        const v = vibes.data?.items.find((i) => i.id === a.id);
        return v ? localized(v.name, i18n.language) : t('discover.vibes');
      }
    }
  };
  const key = (a: ActiveFilter): string =>
    a.kind === 'toggle' || a.kind === 'distance' ? a.key : a.id;
  return (
    <View style={styles.row} testID="active-filters">
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.grow}
        contentContainerStyle={styles.chips}
      >
        {active.map((a) => {
          const name = label(a);
          return (
            <Pressable
              key={`${a.kind}-${key(a)}`}
              accessibilityRole="button"
              accessibilityLabel={t('discover.removeFilter', { name })}
              onPress={() => {
                onChange(withoutFilter(filters, a));
              }}
              style={[styles.target, { minHeight: theme.minTouchTarget }]}
              testID={`active-filter-${key(a)}`}
            >
              <View
                style={[
                  styles.chip,
                  {
                    minHeight: CHIP_HEIGHT - 4,
                    borderRadius: theme.radii.chip,
                    backgroundColor: theme.colors.surfaceAlt,
                    borderColor: theme.colors.border,
                  },
                ]}
              >
                <Text variant="caption" numberOfLines={1} style={styles.label}>
                  {name}
                </Text>
                <Icon icon={X} size={12} color={theme.colors.textMuted} strokeWidth={2.2} />
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('discover.clearFilters')}
        onPress={onClear}
        style={[styles.target, styles.clear, { minHeight: theme.minTouchTarget }]}
        testID="clear-active-filters"
      >
        <Text variant="label" style={styles.underline}>
          {t('discover.clear')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flexGrow: 1, flexShrink: 1 },
  chips: { gap: 6, alignItems: 'center' },
  target: { justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: { fontWeight: '600' },
  clear: { paddingHorizontal: 4 },
  underline: { textDecorationLine: 'underline' },
});

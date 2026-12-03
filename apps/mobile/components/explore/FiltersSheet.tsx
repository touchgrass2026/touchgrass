import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import { localized, useInterests, useVibeTags } from '../../src/features/catalog/api';
import {
  clearSheetFilters,
  DISTANCES,
  type DiscoverFilters,
  distanceFor,
  SORTS,
  TOGGLES,
} from '../../src/features/discovery/filters';
import { useTheme } from '../../src/theme/theme';
import { categoryLook } from '../category';
import { ChipGroup } from '../ChipGroup';
import { Sheet } from '../DateTimeFields';
import { ChevronDown, ChevronRight, Grid } from '../icons';
import { PickList } from '../PickList';
import { Button, Chip, Icon, Pressable, Text } from '../ui';

/** Categories shown as chips; the rest are one tap away in the searchable list. */
const TOP_CATEGORIES = 12;

/**
 * Explore filters as one chip-based sheet (D-231): quick filters, category, distance in plain words and the
 * order, all as compact chips; mood folded away until wanted. Time is not here: it is set in one place only,
 * the chips on Explore. Changes apply as they are made, and the primary button says how many plans match
 * ("Show 23 plans", from the feed's own count) and closes the sheet.
 */
export function FiltersSheet({
  filters,
  onChange,
  onClose,
  total,
  counting = false,
}: {
  filters: DiscoverFilters;
  onChange: (next: DiscoverFilters) => void;
  onClose: () => void;
  /** Plans matching the current filters; null while unknown. */
  total: number | null;
  /** The count is being refreshed after a change. */
  counting?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const interests = useInterests();
  const vibes = useVibeTags();
  const [allCategories, setAllCategories] = useState(false);
  const [moodOpen, setMoodOpen] = useState(filters.vibeTagIds.length > 0);
  const set = <K extends keyof DiscoverFilters>(k: K, v: DiscoverFilters[K]): void => {
    onChange({ ...filters, [k]: v });
  };
  const categories = interests.data?.items ?? [];
  const top = categories.slice(0, TOP_CATEGORIES);
  // A category picked from the full list still shows as a chip, first.
  const picked = categories.find((c) => c.id === filters.categoryId);
  const shown = picked && !top.includes(picked) ? [picked, ...top.slice(0, -1)] : top;
  const distance = distanceFor(filters.radiusKm);
  const showLabel =
    counting || total === null
      ? t('discover.showPlans')
      : total === 0
        ? t('discover.showNoPlans')
        : t('discover.showPlansCount', { count: total });

  return (
    <Sheet
      title={t('discover.filters')}
      onClose={onClose}
      testID="filters-panel"
      footer={
        <>
          <Button
            label={t('discover.clear')}
            variant="ghost"
            onPress={() => {
              onChange(clearSheetFilters(filters));
            }}
            testID="clear-filters"
          />
          <View style={styles.grow}>
            <Button
              label={showLabel}
              onPress={onClose}
              accessibilityHint={t('discover.showPlansHint')}
              testID="filters-apply"
            />
          </View>
        </>
      }
    >
      <Section title={t('discover.quickFilters')}>
        <View style={styles.chips}>
          {TOGGLES.map((k) => (
            <Chip
              key={k}
              label={t(`discover.${k}`)}
              selected={filters[k]}
              onToggle={() => {
                set(k, !filters[k]);
              }}
              testID={`toggle-${k}`}
            />
          ))}
        </View>
      </Section>

      <Section title={t('discover.category')}>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {shown.map((c) => (
            <Chip
              key={c.id}
              kind="radio"
              label={localized(c.name, i18n.language)}
              icon={categoryLook(c).glyph}
              selected={filters.categoryId === c.id}
              onToggle={() => {
                set('categoryId', filters.categoryId === c.id ? null : c.id);
              }}
              testID={`category-chip-${c.slug}`}
            />
          ))}
          {categories.length > TOP_CATEGORIES ? (
            <Chip
              label={t('discover.moreCategories')}
              icon={Grid}
              selected={false}
              onToggle={() => {
                setAllCategories(true);
              }}
              testID="filter-category"
            />
          ) : null}
        </View>
      </Section>

      <Section title={t('discover.distanceLabel')}>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {DISTANCES.map((d) => (
            <Chip
              key={d.key}
              kind="radio"
              label={t(`discover.distance_${d.key}`, { km: d.km })}
              selected={distance.key === d.key}
              onToggle={() => {
                set('radiusKm', d.km);
              }}
              testID={`radius-${String(d.km)}`}
            />
          ))}
        </View>
      </Section>

      <Section title={t('discover.sortLabel')}>
        <View style={styles.chips} accessibilityRole="radiogroup">
          {SORTS.map((s) => (
            <Chip
              key={s}
              kind="radio"
              label={t(`discover.sort_${s}`)}
              selected={filters.sort === s}
              onToggle={() => {
                set('sort', s);
              }}
              testID={`sort-${s}`}
            />
          ))}
        </View>
      </Section>

      {/* Mood is folded away: most people never need it, and twelve more chips would bury the rest. */}
      <View style={styles.section}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            filters.vibeTagIds.length > 0
              ? `${t('discover.vibes')}, ${String(filters.vibeTagIds.length)}`
              : t('discover.vibes')
          }
          accessibilityState={{ expanded: moodOpen }}
          onPress={() => {
            setMoodOpen(!moodOpen);
          }}
          style={[styles.disclosure, { minHeight: theme.minTouchTarget }]}
          testID="filter-vibe"
        >
          <Text variant="overline" tone="muted" style={styles.grow}>
            {filters.vibeTagIds.length > 0
              ? `${t('discover.vibes')} (${String(filters.vibeTagIds.length)})`
              : t('discover.vibes')}
          </Text>
          <Icon
            icon={moodOpen ? ChevronDown : ChevronRight}
            size={16}
            color={theme.colors.textMuted}
          />
        </Pressable>
        {moodOpen ? (
          <ChipGroup
            label={t('discover.vibes')}
            mode="multi"
            max={5}
            options={(vibes.data?.items ?? []).map((v) => ({
              id: v.id,
              label: localized(v.name, i18n.language),
            }))}
            selected={filters.vibeTagIds}
            onChange={(ids) => {
              set('vibeTagIds', ids);
            }}
            testIDPrefix="filter-vibe"
          />
        ) : null}
      </View>

      {allCategories ? (
        <Sheet
          title={t('discover.category')}
          onClose={() => {
            setAllCategories(false);
          }}
          testID="filter-category-sheet"
        >
          <PickList
            label={t('discover.category')}
            mode="single"
            searchFrom={0}
            options={categories.map((c) => ({
              id: c.id,
              label: localized(c.name, i18n.language),
              icon: categoryLook(c).glyph,
            }))}
            selected={filters.categoryId ? [filters.categoryId] : []}
            onChange={(ids) => {
              const [id] = ids;
              set('categoryId', id ?? null);
              setAllCategories(false);
            }}
            testIDPrefix="filter-category"
          />
        </Sheet>
      ) : null}
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text variant="overline" tone="muted" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 2 },
  // Chips carry their own touch-target padding: no row gap needed.
  chips: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 8 },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
});

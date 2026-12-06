import { planTags, type RailKey } from '../../src/features/discovery/sections';
import { type EventSummary, type FeedItem, media } from '@touchgrass/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useTranslation } from 'react-i18next';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { localized } from '../../src/features/catalog/api';
import { formatWhen } from '../../src/features/events/format';
import { useTheme } from '../../src/theme/theme';
import { CategoryPill } from '../CategoryPill';
import { PlanCover } from '../PlanCover';
import { AnimatedPressable, FadeIn, Pressable, staggerDelay, Text, usePressScale } from '../ui';

const GAP = 12;
/** Two whole tiles and a clear part of the third, so the row reads as one that scrolls (D-231). */
const TILES_IN_VIEW = 2.35;

/**
 * A short sideways row of plans (Explore D-155/D-231, Plans D-158): a heading with "See all", then photo tiles
 * that snap one by one. Two whole tiles fit with a clear peek of the next, never a sliver. Runs edge to edge;
 * each tile is a labelled button.
 */
export function PlanRail({
  railKey,
  title,
  items,
  gutter,
  onOpen,
  onSeeAll,
}: {
  railKey: string;
  title: string;
  items: EventSummary[];
  gutter: number;
  onOpen: (item: EventSummary) => void;
  /** Shows the whole set (e.g. turns on the matching filter); the header gets a "See all" link. */
  onSeeAll?: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const tile = Math.round((width - gutter - GAP * 2) / TILES_IN_VIEW);
  return (
    <View style={styles.wrap} testID={`rail-${railKey}`}>
      <View style={styles.head}>
        <Text variant="heading" accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
        {onSeeAll ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('explore.seeAllOf', { title })}
            onPress={onSeeAll}
            hitSlop={8}
            style={[styles.seeAll, { minHeight: theme.minTouchTarget }]}
            testID={`see-all-${railKey}`}
          >
            <Text variant="label" tone="muted">
              {t('common.seeAll')}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <FlatList
        data={items}
        horizontal
        // A tap on a card opens it even while the keyboard is up (search results), instead of only closing it.
        keyboardShouldPersistTaps="handled"
        keyExtractor={(i) => i.id}
        showsHorizontalScrollIndicator={false}
        snapToInterval={tile + GAP}
        decelerationRate="fast"
        style={{ marginHorizontal: -gutter }}
        contentContainerStyle={{ paddingHorizontal: gutter, gap: GAP }}
        renderItem={({ item, index }) => (
          <FadeIn delay={staggerDelay(index, 50, 4)}>
            <PlanTile
              item={item}
              railKey={railKey}
              width={tile}
              onOpen={() => {
                onOpen(item);
              }}
            />
          </FadeIn>
        )}
      />
    </View>
  );
}

function PlanTile({
  item,
  railKey,
  width,
  onOpen,
}: {
  item: EventSummary;
  railKey: string;
  width: number;
  onOpen: () => void;
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const press = usePressScale(0.96);
  const when = formatWhen(item.startsAt, i18n.language, item.timezone);
  const going = t('explore.going', { count: item.goingCount });
  // What else makes it special, besides this row's theme (D-220): rows no longer repeat plans.
  const tags =
    'reasons' in item
      ? planTags(item as FeedItem, railKey as RailKey)
          .map((k) => t(`explore.tags.${k}`))
          .join(' · ')
      : '';
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={[
        item.title,
        item.category && !item.mystery ? localized(item.category.name, i18n.language) : null,
        when,
        going,
        tags || null,
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint={t('a11y.opensScreen', { screen: item.title })}
      onPress={onOpen}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      testID={`tile-${railKey}-${item.slug}`}
      style={[styles.tile, { width }, press.scaleStyle]}
    >
      {/* A poster (D-233): 4:5 photo, one tag top-left, the title on the scrim over its lower part. */}
      <View
        style={[
          styles.poster,
          { width, backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radii.lg },
        ]}
      >
        <PlanCover plan={item} size="sm" />
        <LinearGradient colors={[media.clear, media.scrim]} style={styles.scrim} />
        {item.mystery ? null : (
          <View style={styles.tag}>
            <CategoryPill
              category={item.category}
              onMedia
              testID={`category-${railKey}-${item.slug}`}
            />
          </View>
        )}
        <Text variant="label" numberOfLines={2} style={styles.onPhoto}>
          {item.title}
        </Text>
      </View>
      <Text variant="overline" numberOfLines={1} style={styles.when}>
        {when}
      </Text>
      <Text variant="overline" tone="muted" numberOfLines={1} style={styles.regular}>
        {[going, tags || null].filter(Boolean).join(' · ')}
      </Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flexGrow: 1, flexShrink: 1 },
  seeAll: { justifyContent: 'center', paddingLeft: 8 },
  tile: { gap: 2 },
  poster: {
    aspectRatio: 4 / 5,
    overflow: 'hidden',
    marginBottom: 8,
    justifyContent: 'flex-end',
    padding: 12,
  },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, height: '45%' },
  tag: { position: 'absolute', left: 10, top: 10, right: 10 },
  onPhoto: { color: media.text },
  when: { fontWeight: '500' },
  regular: { fontWeight: '400' },
});

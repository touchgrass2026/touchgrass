import { useQueryClient } from '@tanstack/react-query';
import { BRAND, type FeedWhen, type GeoPoint } from '@touchgrass/shared';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BackHandler, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { Avatar } from '../../../components/Avatar';
import { BrandLogo } from '../../../components/BrandLogo';
import { DiscoverMap } from '../../../components/DiscoverMap';
import { EventCard, type EventCardLayout } from '../../../components/EventCard';
import { FeedSkeleton } from '../../../components/FeedSkeleton';
import { NotificationBell } from '../../../components/NotificationBell';
import { FreeNowStrip } from '../../../components/engagement/FreeNowStrip';
import { ActiveFilters } from '../../../components/explore/ActiveFilters';
import { FiltersSheet } from '../../../components/explore/FiltersSheet';
import { PlanRail } from '../../../components/explore/PlanRail';
import { useGuideTarget } from '../../../components/guide/targets';
import { ListIcon, MapFold, Search, Sliders } from '../../../components/icons';
import { StoryTray } from '../../../components/stories/StoryTray';
import {
  Button,
  Card,
  CHIP_HEIGHT,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  OfflineState,
  Pressable,
  Screen,
  SCREEN_GUTTER,
  Text,
} from '../../../components/ui';
import { useFlag } from '../../../src/features/app-config/use-flag';
import { useFeed, useFeedClick } from '../../../src/features/discovery/api';
import {
  activeFilterCount,
  clearSheetFilters,
  DEFAULT_FILTERS,
  type DiscoverFilters,
} from '../../../src/features/discovery/filters';
import { buildSections, type RailKey } from '../../../src/features/discovery/sections';
import { ENGAGEMENT_KEYS } from '../../../src/features/engagement/api';
import { formatDay } from '../../../src/features/events/format';
import { openPlan } from '../../../src/features/events/open-plan';
import { useMe } from '../../../src/features/me/api';
import { flatten } from '../../../src/features/social/api';
import { STORY_KEYS } from '../../../src/features/stories/api';
import { useIsOffline } from '../../../src/hooks/use-is-offline';
import { useRefreshOnFocus } from '../../../src/hooks/use-refresh-on-focus';
import { errorMessage } from '../../../src/lib/errors';
import { useTabPress } from '../../../src/lib/tab-press';
import { useTheme } from '../../../src/theme/theme';

const WHENS: FeedWhen[] = ['any', 'tonight', 'tomorrow', 'weekend'];
/** How many of the main list's plans show as 4:5 posters before the calmer cards (D-233). */
const POSTERS = 2;
const LIST_LAYOUT: EventCardLayout = 'row';

/**
 * Explore / Discover (F-DSC-01..08), calmer since D-231: a plain header with the date and weather, search and
 * the list/map switch, stories and Free now, then one row of chips (Filters and the time, the only place time
 * is set) with the sheet's filters as removable chips under it. The content is one vertical list of plan cards
 * with real photos; at most two short rows sit above it ("Your squad is going", "Tonight").
 */
export default function DiscoverScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const theme = useTheme();
  const me = useMe();
  const offline = useIsOffline();
  const [filters, setFilters] = useState<DiscoverFilters>(DEFAULT_FILTERS);
  const [location, setLocation] = useState<GeoPoint | null>(null);
  const [locationAsked, setLocationAsked] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [view, setView] = useState<'list' | 'map'>('list');
  // The list/map switch is the tour's first stop (D-205).
  const viewTarget = useGuideTarget('view');
  const mapEnabled = useFlag('map_view');
  const feed = useFeed(filters, location);
  // New plans, stories and who's free, without restarting the app (D-215): on returning to the tab, on
  // pull-down, and every minute while Explore is open (see the queries).
  const queryClient = useQueryClient();
  const refresh = (): Promise<unknown> =>
    Promise.all([
      feed.refetch(),
      queryClient.invalidateQueries({ queryKey: STORY_KEYS.tray }),
      queryClient.invalidateQueries({ queryKey: ENGAGEMENT_KEYS.free }),
    ]);
  useRefreshOnFocus([refresh]);
  const click = useFeedClick();
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const showingMap = view === 'map' && mapEnabled;

  // Back from the map goes to the list instead of leaving the app (D-232); the list keeps the usual back.
  useEffect(() => {
    if (!showingMap) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setView('list');
      return true;
    });
    return () => {
      sub.remove();
    };
  }, [showingMap]);

  // The Explore dock button always lands on the list: from the map it switches back, and on the list it
  // scrolls to the top (D-232).
  useTabPress('discover', ({ wasFocused }) => {
    if (view === 'map') setView('list');
    else if (wasFocused) scrollRef.current?.scrollTo({ y: 0, animated: true });
  });

  useEffect(() => {
    void (async () => {
      const perm = await Location.getForegroundPermissionsAsync();
      setLocationAsked(perm.granted || !perm.canAskAgain);
      if (!perm.granted) return;
      const pos = await Location.getLastKnownPositionAsync();
      if (pos) setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
    })();
  }, []);

  const askLocation = async (): Promise<void> => {
    const perm = await Location.requestForegroundPermissionsAsync();
    setLocationAsked(true);
    if (!perm.granted) return;
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
  };

  const set = <K extends keyof DiscoverFilters>(key: K, value: DiscoverFilters[K]): void => {
    setFilters((f) => ({ ...f, [key]: value }));
  };
  const firstPage = feed.data?.pages[0];
  const items = flatten(feed.data);
  const feedPositionOf = (id: string): number | null => {
    const at = items.findIndex((i) => i.id === id);
    return at >= 0 ? at : null;
  };
  /** Opens a plan with the rest of its row, so the plan screen can swipe through them (D-219). */
  const openEvent = (id: string, position: number | null, row: readonly { id: string }[]): void => {
    if (firstPage && position !== null)
      click.mutate({ requestId: firstPage.requestId, eventId: id, position });
    openPlan(router, id, row, {
      feed: firstPage ? { requestId: firstPage.requestId, positionOf: feedPositionOf } : null,
    });
  };
  const nFilters = activeFilterCount(filters);
  const narrowed = nFilters > 0 || filters.when !== 'any';
  const weather = firstPage?.weather;
  const clearAll = (): void => {
    setFilters({ ...DEFAULT_FILTERS, sort: filters.sort });
  };

  let body;
  if (feed.isPending) body = <FeedSkeleton label={t('states.loading')} />;
  else if (feed.isError)
    body = offline ? (
      <OfflineState onRetry={() => void feed.refetch()} />
    ) : (
      <ErrorState
        message={errorMessage(t, feed.error) ?? undefined}
        onRetry={() => void feed.refetch()}
      />
    );
  else if (items.length === 0)
    body = narrowed ? (
      <EmptyState
        title={null}
        body={t('discover.emptyFiltered')}
        actionLabel={t('discover.clearFilters')}
        onAction={clearAll}
      />
    ) : (
      <EmptyState
        title={null}
        body={t('discover.empty')}
        actionLabel={t('events.plot')}
        onAction={() => {
          router.push('/plot');
        }}
      />
    );
  else {
    // At most two short rows, then everything else once as the main list (D-220, D-231). A row the filters
    // already cover is left out.
    const skip: RailKey[] = [
      ...(filters.squadGoing ? (['squad'] as const) : []),
      ...(filters.when !== 'any' ? (['tonight'] as const) : []),
    ];
    const sections = buildSections(items, new Date(), skip);
    const seeAll: Record<RailKey, () => void> = {
      squad: () => {
        set('squadGoing', true);
      },
      tonight: () => {
        set('when', 'tonight');
      },
    };
    body = (
      <>
        {sections.rails.map((rail) => (
          <PlanRail
            key={rail.key}
            railKey={rail.key}
            title={t(`explore.rails.${rail.key}`)}
            items={rail.items}
            gutter={SCREEN_GUTTER}
            onSeeAll={seeAll[rail.key]}
            onOpen={(item) => {
              openEvent(item.id, feedPositionOf(item.id), rail.items);
            }}
          />
        ))}
        {sections.rest.length > 0 ? (
          <View style={styles.list} testID="more-plans">
            <Text
              variant="heading"
              accessibilityRole="header"
              testID="more-plans-title"
              style={styles.sectionTitle}
            >
              {sections.rails.length > 0
                ? t('explore.morePlans')
                : sections.quiet
                  ? t('explore.plansNear')
                  : t('explore.allPlans')}
            </Text>
            {sections.rest.map((item, i) => (
              <EventCard
                key={item.id}
                event={item}
                feed={item}
                // The first plans as posters, then a calmer, shorter card (D-233).
                layout={i < POSTERS ? 'poster' : LIST_LAYOUT}
                onOpen={() => {
                  openEvent(item.id, feedPositionOf(item.id), sections.rest);
                }}
              />
            ))}
          </View>
        ) : null}
        {feed.hasNextPage ? (
          <Button
            label={t('explore.showMorePlans')}
            variant="tertiary"
            loading={feed.isFetchingNextPage}
            onPress={() => void feed.fetchNextPage()}
            testID="load-more-plans"
          />
        ) : null}
      </>
    );
  }

  const myName = me.data?.displayName ?? t('nav.profile');
  const searchRow = (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('discover.search')}
        onPress={() => {
          router.push('/search');
        }}
        testID="open-search"
        style={[
          styles.search,
          {
            minHeight: theme.minTouchTarget + 4,
            backgroundColor: theme.colors.surfaceRaised,
            borderColor: theme.colors.hairline,
            borderRadius: theme.radii.md,
          },
        ]}
      >
        <Icon icon={Search} size={16} color={theme.colors.textMuted} />
        <Text tone="faint" numberOfLines={1}>
          {t('discover.searchPlaceholder')}
        </Text>
      </Pressable>
      {mapEnabled ? (
        // One button naming where it takes you (D-206): "Map" in the list, "List" on the map.
        <Pressable
          {...viewTarget}
          accessibilityRole="button"
          accessibilityLabel={view === 'list' ? t('discover.map') : t('discover.list')}
          accessibilityHint={
            view === 'list' ? t('discover.showMapHint') : t('discover.showListHint')
          }
          onPress={() => {
            setView(view === 'list' ? 'map' : 'list');
          }}
          testID="view-switch"
          style={[
            styles.switch,
            {
              minHeight: theme.minTouchTarget + 4,
              backgroundColor: theme.colors.surfaceRaised,
              borderColor: theme.colors.hairline,
              borderRadius: theme.radii.md,
            },
          ]}
        >
          <Icon icon={view === 'list' ? MapFold : ListIcon} size={18} color={theme.colors.text} />
          <Text variant="label">{view === 'list' ? t('discover.map') : t('discover.list')}</Text>
        </Pressable>
      ) : null}
    </View>
  );

  // Map view (D-153): the map fills the whole screen, with search and the list/map switch floating on top.
  if (showingMap)
    return (
      <View
        style={[styles.full, { backgroundColor: theme.colors.background }]}
        testID="discover-screen"
      >
        <DiscoverMap
          center={location ?? firstPage?.center ?? { lat: 17.385, lng: 78.4867 }}
          filters={filters}
          onOpen={(pin, pins) => {
            openEvent(pin.id, null, pins);
          }}
          overlay={searchRow}
        />
      </View>
    );

  return (
    <Screen testID="discover-screen" onRefresh={refresh} scrollRef={scrollRef}>
      <View style={styles.header}>
        <View style={styles.grow}>
          <View style={styles.brandRow}>
            <BrandLogo size={26} decorative />
            <Text variant="title" accessibilityRole="header" style={styles.brand}>
              {BRAND.name}
            </Text>
          </View>
          {/* The day and the weather, one quiet line (D-231). */}
          <Text variant="overline" tone="muted" style={styles.dateLine} testID="date-line">
            {formatDay(new Date(), i18n.language)}
            {weather ? (
              <Text variant="overline" tone="muted" style={styles.dateLine} testID="weather-chip">
                {` · ${t('discover.weatherNow', {
                  temp: Math.round(weather.tempC),
                  condition: t(`discover.conditions.${weather.condition}`),
                })}`}
              </Text>
            ) : null}
          </Text>
        </View>
        <NotificationBell />
        <IconButton
          icon={<Avatar photo={me.data?.photos[0]?.urls ?? null} name={myName} size={34} />}
          label={t('nav.profile')}
          onPress={() => {
            router.push('/profile');
          }}
          testID="open-profile"
        />
      </View>
      {searchRow}
      <StoryTray />
      <FreeNowStrip />
      {!location && !locationAsked ? (
        <Card>
          <Text tone="muted">{t('discover.locationPrompt')}</Text>
          <Button
            label={t('discover.useLocation')}
            variant="secondary"
            onPress={() => void askLocation()}
            testID="use-location"
          />
        </Card>
      ) : null}
      <View style={styles.filterBlock}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -SCREEN_GUTTER }}
          contentContainerStyle={[styles.chips, { paddingHorizontal: SCREEN_GUTTER }]}
          testID="discover-chips"
        >
          {/* Filters first, with a count; the full set lives in a bottom sheet (D-198, D-231). */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={
              nFilters > 0
                ? `${t('discover.filters')} (${String(nFilters)})`
                : t('discover.filters')
            }
            accessibilityState={{ expanded: showFilters }}
            onPress={() => {
              setShowFilters(true);
            }}
            style={[styles.target, { minHeight: theme.minTouchTarget }]}
            testID="more-filters"
          >
            <View
              style={[
                styles.filtersButton,
                {
                  minHeight: CHIP_HEIGHT,
                  borderRadius: theme.radii.chip,
                  borderColor: nFilters > 0 ? theme.colors.selected : theme.colors.hairline,
                  backgroundColor: theme.colors.surfaceRaised,
                },
              ]}
            >
              <Icon icon={Sliders} size={16} color={theme.colors.text} />
              <Text variant="label" numberOfLines={1}>
                {nFilters > 0
                  ? `${t('discover.filters')} (${String(nFilters)})`
                  : t('discover.filters')}
              </Text>
            </View>
          </Pressable>
          <View style={[styles.divider, { backgroundColor: theme.colors.surfaceHigh }]} />
          {WHENS.map((w) => (
            <Chip
              key={w}
              kind="radio"
              label={t(`discover.${w}`)}
              selected={filters.when === w}
              onToggle={() => {
                set('when', w);
              }}
              testID={`when-${w}`}
            />
          ))}
        </ScrollView>
        <ActiveFilters
          filters={filters}
          onChange={setFilters}
          onClear={() => {
            setFilters(clearSheetFilters(filters));
          }}
        />
      </View>
      {showFilters ? (
        <FiltersSheet
          filters={filters}
          onChange={setFilters}
          total={feed.isPending ? null : (firstPage?.total ?? null)}
          counting={feed.isFetching && !feed.isFetchingNextPage}
          onClose={() => {
            setShowFilters(false);
          }}
        />
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brand: { fontWeight: '700' },
  dateLine: { fontWeight: '400' },
  switch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  list: { gap: 24 },
  search: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderWidth: 1,
  },
  filterBlock: { gap: 0 },
  sectionTitle: { marginBottom: -12 },
  chips: { columnGap: 8, alignItems: 'center' },
  target: { justifyContent: 'center' },
  filtersButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderWidth: 1,
  },
  divider: { width: StyleSheet.hairlineWidth, height: 22 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flexGrow: 1, flexShrink: 1 },
  full: { flex: 1 },
});

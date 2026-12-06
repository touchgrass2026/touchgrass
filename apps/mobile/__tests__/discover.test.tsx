import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { FeedItem } from '@touchgrass/shared';
import * as Location from 'expo-location';
import type { BottomTabBarProps } from 'expo-router/tabs';
import { BackHandler, ScrollView, StyleSheet } from 'react-native';
import DiscoverScreen from '../app/(app)/(tabs)/discover';
import { DockTabBar } from '../components/DockTabBar';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SearchScreen from '../app/(app)/search';
import { PlanRail } from '../components/explore/PlanRail';
import { EventCard } from '../components/EventCard';
import { friendsGoingText } from '../src/features/events/format';
import { createI18n } from '../src/i18n/i18n';
import {
  activeFilterCount,
  activeFilters,
  clearSheetFilters,
  DEFAULT_FILTERS,
  distanceFor,
  feedParams,
  regionToBox,
  withoutFilter,
} from '../src/features/discovery/filters';
import { useAuthStore } from '../src/stores/auth-store';
import { useBrowseStore } from '../src/stores/browse-store';
import {
  authResponseFixture,
  FakeApi,
  ids,
  interestsFixture,
  vibesFixture,
} from '../test/fake-api';
import { mockRouter, renderWithProviders, resetStores } from '../test-utils';

const person = (id: string, displayName: string) => ({
  id,
  displayName,
  photo: null,
  verified: false,
  mutualFriendCount: 1,
});
const pal = person(ids.other, 'Rohan K.');
const mutual = person('0192f3a4-5b6c-7d8e-9f01-00000000aaaa', 'Sneha P.');
const REQUEST_ID = '0192f3a4-5b6c-7d8e-9f01-0000000feed1';

function item(n: number, overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    id: `0192f3a4-5b6c-7d8e-9f01-00000000e${String(n).padStart(3, '0')}`,
    slug: `Slug${String(n).padStart(4, '0')}`,
    type: 'plan',
    status: 'published',
    title: `Plan ${String(n)}`,
    cover: null,
    startsAt: '2026-11-03T12:30:00.000Z',
    endsAt: '2026-11-03T14:30:00.000Z',
    timezone: 'Asia/Kolkata',
    location: {
      kind: 'exact',
      point: { lat: 17.44, lng: 78.35 },
      address: 'Lake Road',
      placeName: 'Lake View Park',
      neighbourhoodName: 'Gachibowli',
    },
    visibility: 'public',
    capacity: 10,
    goingCount: 5,
    spotsLeft: 5,
    waitlistCount: 0,
    pricePaise: 0,
    soloFriendly: true,
    smallGroup: false,
    mystery: false,
    indoor: true,
    accessibility: { stepFree: false, accessibleRestroom: false, quietSpace: false },
    category: null,
    host: { topHost: false },
    viewer: {
      rsvp: null,
      isHost: false,
      hostRole: null,
      invitedBy: null,
      offer: null,
      plusOne: null,
      waitlistPosition: null,
      canRsvp: true,
      blockedReason: null,
      canCheckIn: false,
      payment: null,
      cooldownUntil: null,
    },
    preview: { people: [pal], total: 5, friends: { people: [], total: 0 } },
    via: null,
    reasons: ['squad_going', 'interests'],
    distanceMeters: 1200,
    weather: { condition: 'rain', tempC: 26, precipitationProbability: 0.9, advice: 'indoor' },
    ...overrides,
  };
}

let api: FakeApi;
beforeEach(async () => {
  resetStores();
  await useAuthStore.getState().signIn(
    authResponseFixture({
      user: {
        id: ids.me,
        status: 'active',
        onboardingComplete: true,
        tutorialComplete: true,
        roles: [],
      },
    }) as never,
  );
  api = new FakeApi()
    .on('GET', '/v1/interests', { status: 200, body: { items: interestsFixture } })
    .on('GET', '/v1/vibe-tags', { status: 200, body: { items: vibesFixture } })
    .on('GET', '/v1/discover/feed', (c) => ({
      status: 200,
      body: {
        items: c.path
          ? [
              item(1),
              item(2, {
                via: mutual,
                preview: { people: [], total: 0, friends: { people: [], total: 0 } },
                reasons: ['friends_of_friends'],
                weather: null,
              }),
            ]
          : [],
        nextCursor: null,
        requestId: REQUEST_ID,
        center: { lat: 17.44, lng: 78.35 },
        weather: { condition: 'clear', tempC: 28.4, precipitationProbability: 0 },
      },
    }))
    .on('POST', '/v1/discover/clicks', { status: 204 });
});

describe('filter helpers', () => {
  it('serialises filters and counts the active ones', () => {
    const f = {
      ...DEFAULT_FILTERS,
      when: 'tonight' as const,
      free: true,
      vibeTagIds: ['a', 'b'],
      radiusKm: 5,
    };
    const p = feedParams(f, { lat: 17.443612, lng: 78.351911 });
    expect(Object.fromEntries(p)).toEqual({
      when: 'tonight',
      vibeTagIds: 'a,b',
      free: 'true',
      sort: 'recommended',
      radiusKm: '5',
      lat: '17.44361',
      lng: '78.35191',
    });
    // Time is set on Explore, not in the sheet, so it does not count (D-231); moods count once.
    expect(activeFilterCount(f)).toBe(3);
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
    expect(activeFilters(f)).toEqual([
      { kind: 'toggle', key: 'free' },
      { kind: 'distance', key: 'nearby' },
      { kind: 'vibe', id: 'a' },
      { kind: 'vibe', id: 'b' },
    ]);
    expect(withoutFilter(f, { kind: 'vibe', id: 'a' }).vibeTagIds).toEqual(['b']);
    expect(withoutFilter(f, { kind: 'distance', key: 'nearby' }).radiusKm).toBe(50);
    expect(withoutFilter(f, { kind: 'toggle', key: 'free' }).free).toBe(false);
    expect(clearSheetFilters(f)).toEqual({ ...DEFAULT_FILTERS, when: 'tonight' });
    // Plain-word distances; an older saved radius maps to the next wider one.
    expect(distanceFor(2).key).toBe('walkable');
    expect(distanceFor(10).key).toBe('acrossTown');
    expect(distanceFor(25).key).toBe('wholeCity');
  });
  it('turns a map region into a capped bounding box and zoom', () => {
    expect(
      regionToBox({ latitude: 17.44, longitude: 78.35, latitudeDelta: 0.1, longitudeDelta: 0.1 }),
    ).toEqual({
      bbox: '78.3000,17.3900,78.4000,17.4900',
      zoom: 12,
    });
    expect(
      regionToBox({ latitude: 17, longitude: 78, latitudeDelta: 30, longitudeDelta: 30 }).bbox,
    ).toBe('77.0000,16.0000,79.0000,18.0000');
  });
});

describe('Discover tab (F-DSC-01..08)', () => {
  it('shows ranked plans with who is going, why, distance, via and weather; logs clicks', async () => {
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    const card = await screen.findByTestId('event-Slug0001');
    expect(card.props.accessibilityLabel).toEqual(expect.stringContaining('Rohan K. +4 more'));
    expect(card.props.accessibilityLabel).toEqual(
      expect.stringContaining('Squad going · Your interests'),
    );
    expect(card.props.accessibilityLabel).toEqual(expect.stringContaining('1.2 km away'));
    expect(card.props.accessibilityLabel).toEqual(expect.stringContaining('it is indoors'));
    expect(screen.getByTestId('event-Slug0002').props.accessibilityLabel).toEqual(
      expect.stringContaining('via Sneha P.'),
    );
    expect(screen.getByTestId('weather-chip')).toHaveTextContent(/28° · Clear$/);
    await fireEvent.press(card);
    // Opened with its row (D-219): the plan screen can swipe through All plans from here.
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/events/[id]',
      params: { id: item(1).id, browse: 'b1' },
    });
    const row = useBrowseStore.getState().contexts.b1;
    expect(row?.ids[row.index]).toBe(item(1).id);
    expect(row?.ids.length).toBeGreaterThan(1);
    expect(row?.feed?.requestId).toBe(REQUEST_ID);
    expect(row?.feed?.positions[row.index]).toBe(0);
    await waitFor(() =>
      expect(api.callsTo('POST', '/v1/discover/clicks')[0]?.body).toEqual({
        requestId: REQUEST_ID,
        eventId: item(1).id,
        position: 0,
      }),
    );
  });

  it('labels curated and featured plans and shows times in the plan’s city zone (F-GRW-03)', async () => {
    api.on('GET', '/v1/discover/feed', {
      status: 200,
      body: {
        items: [
          item(3, {
            type: 'curated',
            reasons: ['featured', 'interests'],
            startsAt: '2026-11-03T12:30:00.000Z',
            timezone: 'Asia/Dubai',
          }),
        ],
        nextCursor: null,
        requestId: REQUEST_ID,
        center: { lat: 17.44, lng: 78.35 },
        weather: null,
      },
    });
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    const card = await screen.findByTestId('event-Slug0003');
    const label = card.props.accessibilityLabel as string;
    expect(label).toContain('Picked by the TouchGrass team');
    expect(label).toContain('Featured in your city · Your interests');
    // 12:30 UTC is 4:30 pm in Dubai (it would be 6:00 pm in IST).
    expect(label).toMatch(/4:30\s?pm/i);
  });

  it('is one list of photo cards with at most two short rows above it, never one plan twice (D-220, D-231)', async () => {
    const items = [
      item(1, { reasons: ['squad_going'] }),
      item(2, { reasons: ['squad_going'] }),
      item(3, { reasons: ['squad_going'] }),
      ...[4, 5, 6, 7, 8, 9].map((n) =>
        item(n, { reasons: ['interests'], soloFriendly: n % 2 === 0 }),
      ),
    ];
    const urls: string[] = [];
    api.on('GET', '/v1/discover/feed', (c) => {
      urls.push(c.url);
      return {
        status: 200,
        body: {
          items,
          nextCursor: null,
          requestId: REQUEST_ID,
          center: { lat: 17.44, lng: 78.35 },
          weather: null,
          total: items.length,
        },
      };
    });
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    await screen.findByTestId('rail-squad', {}, { timeout: 20_000 });
    expect(screen.queryByTestId('hero-carousel')).toBeNull();
    expect(screen.getByRole('header', { name: 'Your squad is going' })).toBeOnTheScreen();
    expect(screen.getByTestId('tile-squad-Slug0001')).toBeOnTheScreen();
    // Too few for any other row: solo and free plans stay in the main list, once.
    expect(screen.queryByRole('header', { name: 'Good to go solo' })).toBeNull();
    expect(screen.getByRole('header', { name: 'More plans' })).toBeOnTheScreen();
    expect(screen.getByTestId('event-Slug0004')).toBeOnTheScreen();
    expect(screen.queryByTestId('event-Slug0001')).toBeNull();
    // Opening from a row logs the plan's real feed position and swipes through that row.
    await fireEvent.press(screen.getByTestId('tile-squad-Slug0002'));
    expect(useBrowseStore.getState().contexts.b1).toMatchObject({
      ids: [item(1).id, item(2).id, item(3).id],
      index: 1,
      feed: { requestId: REQUEST_ID, positions: [0, 1, 2] },
    });
    await waitFor(() =>
      expect(api.callsTo('POST', '/v1/discover/clicks')[0]?.body).toMatchObject({ position: 1 }),
    );
    // "See all" turns on the matching filter; the row it made redundant goes, its plans join the list.
    await fireEvent.press(screen.getByTestId('see-all-squad'));
    await waitFor(() =>
      expect(new URL(urls[urls.length - 1] ?? 'http://x').searchParams.get('squadGoing')).toBe(
        'true',
      ),
    );
    expect(await screen.findByTestId('event-Slug0001', {}, { timeout: 20_000 })).toBeOnTheScreen();
    expect(screen.queryByTestId('rail-squad')).toBeNull();
    expect(screen.getByTestId('active-filter-squadGoing')).toHaveAccessibleName(
      'Remove filter: Squad going',
    );
  }, 40_000);

  it('with only a few plans, Explore is one list with no repeats (D-220)', async () => {
    const items = [
      item(1, { reasons: ['squad_going'], soloFriendly: true }),
      item(2, { reasons: ['squad_going'], soloFriendly: true }),
    ];
    api.on('GET', '/v1/discover/feed', {
      status: 200,
      body: {
        items,
        nextCursor: null,
        requestId: REQUEST_ID,
        center: { lat: 17.44, lng: 78.35 },
        weather: null,
      },
    });
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    expect(
      await screen.findByRole('header', { name: 'Plans near you' }, { timeout: 20_000 }),
    ).toBeOnTheScreen();
    expect(screen.getAllByTestId('event-Slug0001')).toHaveLength(1);
    expect(screen.getAllByTestId('event-Slug0002')).toHaveLength(1);
    expect(screen.queryByRole('header', { name: 'Your squad is going' })).toBeNull();
    expect(screen.queryByRole('header', { name: 'Good to go solo' })).toBeNull();
  }, 40_000);

  it('quick chips and the filter sheet change the query; the count and removable chips follow (D-231)', async () => {
    const urls: string[] = [];
    api.on('GET', '/v1/discover/feed', (c) => {
      urls.push(c.url);
      const free = new URL(c.url).searchParams.get('free') === 'true';
      return {
        status: 200,
        body: {
          items: [],
          nextCursor: null,
          requestId: REQUEST_ID,
          center: { lat: 17.44, lng: 78.35 },
          weather: null,
          total: free ? 1 : 23,
        },
      };
    });
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    // Nothing yet and no filters: one sentence and a way to plot.
    expect(await screen.findByText('No plans yet. Plot the first one.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('when-tonight'));
    // With a filter set, the empty state offers to clear it.
    expect(await screen.findByText('No plans match these filters.')).toBeOnTheScreen();
    // Everything else lives in one chip-based sheet: quick filters, category, distance, order, mood.
    await fireEvent.press(screen.getByTestId('more-filters'));
    expect(await screen.findByTestId('filters-panel')).toBeOnTheScreen();
    expect(await screen.findByRole('button', { name: 'Show 23 plans' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('toggle-free'));
    expect(await screen.findByRole('button', { name: 'Show 1 plan' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('sort-nearest'));
    expect(screen.getByRole('radio', { name: 'Whole city' })).toBeChecked();
    await fireEvent.press(screen.getByTestId('radius-15'));
    await fireEvent.press(screen.getByTestId('toggle-stepFree'));
    await fireEvent.press(screen.getByTestId('filter-vibe'));
    await fireEvent.press(await screen.findByTestId(`filter-vibe-${vibesFixture[0]?.id ?? ''}`));
    await waitFor(() => {
      const last = new URL(urls[urls.length - 1] ?? 'http://x').searchParams;
      expect(Object.fromEntries(last)).toMatchObject({
        when: 'tonight',
        free: 'true',
        stepFree: 'true',
        sort: 'nearest',
        radiusKm: '15',
        vibeTagIds: vibesFixture[0]?.id,
      });
    });
    expect(screen.getByTestId('more-filters')).toHaveTextContent('Filters (4)');
    await fireEvent.press(screen.getByTestId('filters-apply'));
    // The sheet's filters show as removable chips on Explore.
    await fireEvent.press(await screen.findByRole('button', { name: 'Remove filter: Free' }));
    await waitFor(() =>
      expect(new URL(urls[urls.length - 1] ?? 'http://x').searchParams.get('free')).toBeNull(),
    );
    expect(screen.getByTestId('active-filter-acrossTown')).toBeOnTheScreen();
    // "Clear" drops the sheet's filters; the time chip stays.
    await fireEvent.press(screen.getByTestId('clear-active-filters'));
    await waitFor(() => {
      const last = new URL(urls[urls.length - 1] ?? 'http://x').searchParams;
      expect(last.get('stepFree')).toBeNull();
      expect(last.get('radiusKm')).toBe('50');
      expect(last.get('when')).toBe('tonight');
    });
    expect(screen.queryByTestId('active-filters')).toBeNull();
    // The empty state's "Clear filters" resets the time too.
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Clear filters' }, { timeout: 10_000 }),
    );
    await waitFor(() =>
      expect(new URL(urls[urls.length - 1] ?? 'http://x').searchParams.get('when')).toBeNull(),
    );
  });

  it('the category chips show the top categories, and More opens the full searchable list', async () => {
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByTestId('more-filters'));
    const first = interestsFixture[0];
    await fireEvent.press(await screen.findByTestId(`category-chip-${first?.slug ?? ''}`));
    await waitFor(() =>
      expect(
        api.calls.some(
          (c) =>
            c.path === '/v1/discover/feed' &&
            new URL(c.url).searchParams.get('categoryId') === first?.id,
        ),
      ).toBe(true),
    );
  });

  it('asks for location and re-centres the feed', async () => {
    jest
      .mocked(Location.getForegroundPermissionsAsync)
      .mockResolvedValueOnce({ granted: false, canAskAgain: true } as never);
    jest
      .mocked(Location.requestForegroundPermissionsAsync)
      .mockResolvedValueOnce({ granted: true } as never);
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    await fireEvent.press(await screen.findByTestId('use-location'));
    await waitFor(() => {
      const urls = api.calls
        .filter((c) => c.path === '/v1/discover/feed')
        .map((c) => new URL(c.url).searchParams.get('lat'));
      expect(urls).toContain('17.44360');
    });
  });

  it('map view lists pins and clusters for everyone, including screen readers', async () => {
    api.on('GET', '/v1/discover/map', {
      status: 200,
      body: {
        pins: [
          {
            id: item(3).id,
            slug: 'Slug0003',
            title: 'Mystery chai',
            center: { lat: 17.45, lng: 78.36 },
            radiusMeters: 2000,
            mystery: true,
            startsAt: '2026-11-03T12:30:00.000Z',
            emoji: '☕',
            category: null,
          },
          {
            id: item(4).id,
            slug: 'Slug0004',
            title: 'Board game night',
            center: { lat: 17.43, lng: 78.38 },
            radiusMeters: 0,
            mystery: false,
            startsAt: '2026-11-03T12:30:00.000Z',
            emoji: null,
            category: {
              slug: 'board-games',
              category: 'games',
              name: { en: 'Board games', te: 'బోర్డ్ గేమ్స్', hi: 'बोर्ड गेम्स' },
            },
          },
        ],
        clusters: [{ center: { lat: 17.41, lng: 78.43 }, count: 7 }],
        truncated: true,
      },
    });
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    // One switch naming where it goes (D-206): "Map" in the list, "List" on the map.
    expect(await screen.findByTestId('view-switch')).toHaveAccessibleName('Map');
    await fireEvent.press(screen.getByRole('button', { name: 'Map' }));
    expect(await screen.findByTestId('pin-Slug0003')).toBeOnTheScreen();
    expect(screen.getByTestId('view-switch')).toHaveAccessibleName('List');
    // Custom pins (D-204): a category badge with its name read out, a neutral lock for mystery plans.
    expect(screen.getByTestId('marker-Slug0004').props.accessibilityLabel).toMatch(
      /^Board game night, Board games, /,
    );
    expect(
      screen.getByTestId('pin-badge-games', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('pin-badge-mystery', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    // The preview cards under the map show the category's photo (D-232); a mystery plan never does.
    expect(
      JSON.stringify(
        screen.getByTestId('pin-Slug0004-cover-photo', { includeHiddenElements: true }).props
          .source,
      ),
    ).toMatch(/\/covers\/board-games\.webp/);
    expect(
      screen.getByTestId('pin-Slug0003-cover-flat', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      screen.queryByTestId('pin-Slug0003-cover-photo', { includeHiddenElements: true }),
    ).toBeNull();
    expect(screen.getByText('7', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '7 plans here' })).toBeOnTheScreen();
    expect(screen.getByText('Zoom in to see every plan here.')).toBeOnTheScreen();
    const mapCall = api.calls.find((c) => c.path === '/v1/discover/map');
    expect(new URL(mapCall?.url ?? 'http://x').searchParams.get('bbox')).toMatch(
      /^[\d.]+,[\d.]+,[\d.]+,[\d.]+$/,
    );
    await fireEvent(screen.getByTestId('discover-mapview'), 'regionChangeComplete', {
      latitude: 17.4,
      longitude: 78.4,
      latitudeDelta: 0.02,
      longitudeDelta: 0.02,
    });
    await waitFor(() =>
      expect(api.calls.filter((c) => c.path === '/v1/discover/map').length).toBeGreaterThanOrEqual(
        2,
      ),
    );
    await fireEvent.press(screen.getByTestId('pin-Slug0003'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/events/[id]',
      params: { id: item(3).id, browse: expect.any(String) as string },
    });
  });

  describe('getting back to the list (D-232)', () => {
    const routes = ['discover', 'plans', 'chats', 'squad'].map((name) => ({
      key: `${name}-k`,
      name,
    }));
    function Dock({ index = 0 }: { index?: number }) {
      return (
        <DockTabBar
          {...({
            state: { index, routes },
            descriptors: Object.fromEntries(
              routes.map((r) => [r.key, { options: { title: r.name } }]),
            ),
            emitter: { emit: () => ({ defaultPrevented: false }) },
            navigateToTab: jest.fn(),
            insets: { top: 0, bottom: 0, left: 0, right: 0 },
          } as unknown as BottomTabBarProps)}
        />
      );
    }
    const openMap = async (): Promise<void> => {
      await fireEvent.press(await screen.findByRole('button', { name: 'Map' }));
      expect(await screen.findByTestId('discover-map')).toBeOnTheScreen();
    };

    it('Android back on the map switches to the list instead of leaving the app', async () => {
      const handlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
      const add = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, h) => {
        handlers.push(h);
        return {
          remove: () => {
            handlers.splice(handlers.indexOf(h), 1);
          },
        };
      });
      try {
        await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
        expect(await screen.findByTestId('view-switch')).toHaveAccessibleName('Map');
        expect(handlers).toHaveLength(0);
        await openMap();
        expect(handlers).toHaveLength(1);
        let handled: boolean | null | undefined = false;
        await act(() => {
          handled = handlers[0]?.({} as never);
        });
        expect(handled).toBe(true);
        expect(screen.queryByTestId('discover-map')).toBeNull();
        expect(screen.getByTestId('view-switch')).toHaveAccessibleName('Map');
        // On the list, back is the app's own again (it exits as before).
        expect(handlers).toHaveLength(0);
      } finally {
        add.mockRestore();
      }
    });

    it('the Explore dock button brings the map back to the list', async () => {
      await renderWithProviders(
        <>
          <DiscoverScreen />
          <Dock />
        </>,
        { fetchFn: api.fetch },
      );
      await openMap();
      await fireEvent.press(screen.getByTestId('dock-discover'));
      expect(screen.queryByTestId('discover-map')).toBeNull();
      expect(screen.getByTestId('view-switch')).toHaveAccessibleName('Map');
    });

    /** The list's scroll view, with its scrollTo watched. */
    const watchScroll = (): jest.SpyInstance => {
      // React Native's Jest preset mocks scroll views; their scrollTo is a shared mock to watch.
      const proto = ScrollView.prototype as unknown as { scrollTo: (o: object) => void };
      return jest.spyOn(proto, 'scrollTo');
    };
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('pressing Explore again on the list scrolls it to the top', async () => {
      await renderWithProviders(
        <>
          <DiscoverScreen />
          <Dock />
        </>,
        { fetchFn: api.fetch },
      );
      await screen.findByTestId('view-switch');
      const scrollTo = watchScroll();
      await fireEvent.press(screen.getByTestId('dock-discover'));
      expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
    });

    it('coming to Explore from another tab keeps its place', async () => {
      await renderWithProviders(
        <>
          <DiscoverScreen />
          <Dock index={1} />
        </>,
        { fetchFn: api.fetch },
      );
      await screen.findByTestId('view-switch');
      const scrollTo = watchScroll();
      await fireEvent.press(screen.getByTestId('dock-discover'));
      expect(scrollTo).not.toHaveBeenCalled();
    });
  });

  it('error and empty states', async () => {
    api.on('GET', '/v1/discover/feed', {
      status: 500,
      body: { error: { code: 'INTERNAL', message: 'x' } },
    });
    await renderWithProviders(<DiscoverScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId('state-error')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('open-search'));
    expect(mockRouter.push).toHaveBeenCalledWith('/search');
  });
});

describe('Search (F-DSC-09)', () => {
  it('debounces, shows plans, people and places, and plots at a place', async () => {
    api.on('GET', '/v1/discover/search', {
      status: 200,
      body: {
        events: [item(4)],
        people: [pal],
        venues: [
          {
            id: '0192f3a4-5b6c-7d8e-9f01-00000000f00d',
            name: 'Lake View Park',
            address: 'Lake Road',
            location: { lat: 17.44, lng: 78.35 },
            neighbourhoodName: 'Gachibowli',
            indoor: false,
            accessibility: { stepFree: false, accessibleRestroom: false, quietSpace: false },
            isPartner: false,
          },
        ],
      },
    });
    await renderWithProviders(<SearchScreen />, { fetchFn: api.fetch });
    await fireEvent.changeText(screen.getByTestId('search-input'), 'lake');
    expect(await screen.findByTestId('event-Slug0004', {}, { timeout: 10_000 })).toBeOnTheScreen();
    expect(api.calls.filter((c) => c.path === '/v1/discover/search')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Rohan K\./ })).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('venue-0192f3a4-5b6c-7d8e-9f01-00000000f00d'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/plot',
      params: { venueId: '0192f3a4-5b6c-7d8e-9f01-00000000f00d', venueName: 'Lake View Park' },
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'People' }));
    await waitFor(() =>
      expect(
        new URL(api.calls[api.calls.length - 1]?.url ?? 'http://x').searchParams.get('type'),
      ).toBe('people'),
    );
  });

  it('lists matching crews and opens one', async () => {
    const crewId = '0192f3a4-5b6c-7d8e-9f01-00000000c0de';
    api.on('GET', '/v1/discover/search', {
      status: 200,
      body: {
        events: [],
        people: [],
        venues: [],
        crews: [
          {
            id: crewId,
            name: 'Lakeside walkers',
            description: 'Sunrise loops.',
            cover: null,
            interestId: null,
            joinPolicy: 'request',
            memberCount: 12,
            nextSession: null,
            viewer: { role: null, status: null },
            held: false,
          },
        ],
      },
    });
    await renderWithProviders(<SearchScreen />, { fetchFn: api.fetch });
    await fireEvent.changeText(screen.getByTestId('search-input'), 'lakeside');
    expect(await screen.findByRole('header', { name: 'Crews' })).toBeOnTheScreen();
    expect(screen.getByTestId(`crew-${crewId}`)).toHaveTextContent(/12 members/);
    await fireEvent.press(screen.getByTestId(`crew-${crewId}`));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/crews/[id]',
      params: { id: crewId },
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Crews' }));
    await waitFor(() =>
      expect(
        new URL(api.calls[api.calls.length - 1]?.url ?? 'http://x').searchParams.get('type'),
      ).toBe('crews'),
    );
  });

  it('says when nothing matches', async () => {
    api.on('GET', '/v1/discover/search', {
      status: 200,
      body: { events: [], people: [], venues: [] },
    });
    await renderWithProviders(<SearchScreen />, { fetchFn: api.fetch });
    await fireEvent.changeText(screen.getByTestId('search-input'), 'zzz');
    expect(await screen.findByText('No results for "zzz".')).toBeOnTheScreen();
    // A dead end still offers somewhere to go.
    expect(screen.getByTestId('search-suggestions')).toBeOnTheScreen();
  });

  it('suggests interests before typing, remembers searches and clears them (D-183)', async () => {
    await AsyncStorage.removeItem('search:recent');
    api.on('GET', '/v1/discover/search', {
      status: 200,
      body: { events: [], people: [], venues: [] },
    });
    const first = await renderWithProviders(<SearchScreen />, { fetchFn: api.fetch });
    const idea = 'Interest 0';
    await fireEvent.press(await screen.findByTestId(`search-idea-${idea}`));
    // Tapping a suggestion searches for it straight away.
    await waitFor(() =>
      expect(
        api
          .callsTo('GET', '/v1/discover/search')
          .some((c) => c.url.includes(encodeURIComponent(idea))),
      ).toBe(true),
    );
    expect(screen.getByTestId('search-input').props.value).toBe(idea);
    await first.unmount();

    // Next time the screen opens, that search is offered again, until it is cleared.
    await renderWithProviders(<SearchScreen />, { fetchFn: api.fetch });
    expect(await screen.findByTestId(`search-recent-${idea}`)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('search-clear-recent'));
    expect(screen.queryByTestId(`search-recent-${idea}`)).toBeNull();
    expect(await AsyncStorage.getItem('search:recent')).toBeNull();
  });
});

describe('plan rows and the keyboard', () => {
  it('a tap on a row tile opens it while a keyboard is up (one tap, not two)', async () => {
    await renderWithProviders(
      <PlanRail
        railKey="rows"
        title="Rows"
        items={[item(1)]}
        gutter={20}
        onOpen={() => undefined}
      />,
    );
    // The row's own scroll view must let taps through, or the first tap only closes the keyboard.
    expect(JSON.stringify(screen.toJSON())).toContain('"keyboardShouldPersistTaps":"handled"');
  });
});

describe('friends going and top hosts (D-210)', () => {
  const meera = person('0192f3a4-5b6c-7d8e-9f01-00000000f001', 'Meera');
  const ravi = person('0192f3a4-5b6c-7d8e-9f01-00000000f002', 'Ravi');
  const kabir = person('0192f3a4-5b6c-7d8e-9f01-00000000f003', 'Kabir');

  it('words the line for one, two and more friends, in every language', () => {
    const en = createI18n('en');
    const t = en.t.bind(en);
    expect(friendsGoingText(t, { people: [], total: 0 })).toBeNull();
    expect(friendsGoingText(t, { people: [meera], total: 1 })).toBe('Meera is going');
    expect(friendsGoingText(t, { people: [meera, ravi], total: 2 })).toBe(
      'Meera and Ravi are going',
    );
    expect(friendsGoingText(t, { people: [meera, ravi, kabir], total: 3 })).toBe(
      'Meera, Ravi and 1 friend are going',
    );
    expect(friendsGoingText(t, { people: [meera, ravi, kabir], total: 4 })).toBe(
      'Meera, Ravi and 2 friends are going',
    );
    for (const lang of ['te', 'hi'] as const) {
      const i = createI18n(lang);
      const line = friendsGoingText(i.t.bind(i), { people: [meera, ravi, kabir], total: 5 });
      expect(line).toContain('Meera');
      expect(line).toContain('3');
      expect(line).not.toContain('discover.');
    }
  });

  it('a card leads with friends going: their faces and the line, friends only', async () => {
    const friendly = item(7, {
      preview: {
        people: [meera, pal],
        total: 6,
        friends: { people: [meera, ravi, kabir], total: 4 },
      },
      host: { topHost: true },
    });
    await renderWithProviders(<EventCard event={friendly} feed={friendly} onOpen={jest.fn()} />);
    const card = screen.getByTestId('event-Slug0007');
    expect(card.props.accessibilityLabel).toEqual(
      expect.stringContaining('Meera, Ravi and 2 friends are going'),
    );
    expect(card.props.accessibilityLabel).not.toContain('pulling up');
    expect(card.props.accessibilityLabel).toEqual(expect.stringContaining('Top host'));
    expect(
      screen.getByTestId('friends-going-Slug0007', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      screen.getByText('Meera, Ravi and 2 friends are going', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('top-host-Slug0007', { includeHiddenElements: true }),
    ).toHaveTextContent('Top host');
  });

  it('the row layout (D-233): a square photo beside when, title, place and count, one button', async () => {
    const plain = item(9);
    await renderWithProviders(
      <EventCard event={plain} feed={plain} onOpen={jest.fn()} layout="row" />,
    );
    const card = screen.getByTestId('event-Slug0009');
    expect(card).toHaveProp('accessibilityRole', 'button');
    expect(card.props.accessibilityLabel).toEqual(expect.stringContaining(plain.title));
    const hidden = { includeHiddenElements: true };
    const cover =
      screen.queryByTestId('cover-Slug0009-photo', hidden) ??
      screen.getByTestId('cover-Slug0009-flat', hidden);
    const thumb = StyleSheet.flatten(cover.parent?.props.style) as { width?: number };
    expect(thumb.width).toBe(96);
  });

  it('without friends going the card keeps who is pulling up and shows no badge', async () => {
    const plain = item(8);
    await renderWithProviders(<EventCard event={plain} feed={plain} onOpen={jest.fn()} />);
    const card = screen.getByTestId('event-Slug0008');
    expect(card.props.accessibilityLabel).toEqual(expect.stringContaining('Rohan K. +4 more'));
    expect(
      screen.queryByTestId('friends-going-Slug0008', { includeHiddenElements: true }),
    ).toBeNull();
    expect(screen.queryByTestId('top-host-Slug0008', { includeHiddenElements: true })).toBeNull();
  });

  it('a row tile has a See all link for the whole set', async () => {
    const onSeeAll = jest.fn();
    await renderWithProviders(
      <PlanRail
        railKey="squad"
        title="Your squad is going"
        items={[item(9, { pricePaise: 0 })]}
        gutter={20}
        onOpen={jest.fn()}
        onSeeAll={onSeeAll}
      />,
    );
    expect(screen.getByTestId('tile-squad-Slug0009')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'See all: Your squad is going' }));
    expect(onSeeAll).toHaveBeenCalled();
  });
});

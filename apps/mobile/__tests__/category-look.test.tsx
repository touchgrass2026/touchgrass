import { act, screen } from '@testing-library/react-native';
import { categoryHues, colors, type EventSummary, SEEDED_INTEREST_SLUGS } from '@touchgrass/shared';
import { type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import { CategoryPill } from '../components/CategoryPill';
import { CATEGORY_GLYPHS, categoryLook, INTEREST_GLYPHS } from '../components/category';
import { EventCard } from '../components/EventCard';
import { Bowl, Dice, Music, Pot } from '../components/icons';
import { GLYPHS, type GlyphName } from '../components/icons/glyphs';
import { PlanCover } from '../components/PlanCover';
import { ClusterBubble, PlanMarker, PlanPinBadge } from '../components/PlanMarker';
import { renderWithProviders } from '../test-utils';

const biryani = {
  id: '0192f3a4-5b6c-7d8e-9f01-0000000000b1',
  slug: 'biryani',
  name: { en: 'Biryani', te: 'బిర్యానీ', hi: 'बिरयानी' },
  emoji: '',
  category: 'food',
};

function event(overrides: Partial<EventSummary> = {}): EventSummary {
  return {
    id: '0192f3a4-5b6c-7d8e-9f01-00000000e001',
    slug: 'Slug0001',
    type: 'plan',
    status: 'published',
    title: 'Biryani crawl',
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
    soloFriendly: false,
    smallGroup: false,
    mystery: false,
    indoor: true,
    accessibility: { stepFree: false, accessibleRestroom: false, quietSpace: false },
    category: biryani,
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
    ...overrides,
  };
}

/** Pins and tags are decorative inside their labelled parents, so query hidden elements too. */
const hidden = { includeHiddenElements: true } as const;

/** Whether a glyph is drawn: the icon stub keeps the SVG markup, so look for the glyph's first path. */
function drawn(name: GlyphName): boolean {
  const d = /d="([^"]+)"/.exec(GLYPHS[name])?.[1] ?? name;
  return JSON.stringify(screen.toJSON()).includes(d);
}

describe('category look (D-204)', () => {
  it('pairs every kind with its own glyph and hue', () => {
    expect(categoryLook(biryani)).toMatchObject({ kind: 'food', glyph: Pot });
    expect(categoryLook(biryani).hue).toBe(categoryHues.coral);
    expect(categoryLook('board-games').glyph).toBe(Dice);
    expect(categoryLook({ slug: 'music-jams', category: 'creative' }).glyph).toBe(Music);
    expect(categoryLook(null).kind).toBe('other');
  });

  it('every seeded interest has a glyph of its own; new ones fall back to their kind (D-232)', () => {
    for (const slug of SEEDED_INTEREST_SLUGS)
      expect([slug, typeof INTEREST_GLYPHS[slug]]).toEqual([slug, 'function']);
    expect(Object.keys(INTEREST_GLYPHS).sort()).toEqual([...SEEDED_INTEREST_SLUGS].sort());
    // Interests an admin adds later take their kind's glyph.
    expect(categoryLook({ slug: 'momos', category: 'food', name: { en: 'Momos' } }).glyph).toBe(
      Bowl,
    );
    expect(categoryLook({ slug: 'frisbee', category: 'active' }).glyph).toBe(CATEGORY_GLYPHS.sport);
  });

  it('the main interests are told apart by their glyph', () => {
    const main = [
      'chai',
      'biryani',
      'cafes',
      'street-food',
      'cooking',
      'desserts',
      'running',
      'cycling',
      'trekking',
      'badminton',
      'cricket',
      'football',
      'yoga',
      'board-games',
      'quiz',
      'gaming',
      'live-music',
      'music-jams',
      'standup',
      'movies',
      'books',
      'theatre',
      'heritage-walks',
      'photography',
      'art',
      'pottery',
      'dance',
      'pets',
      'volunteering',
      'plants',
    ];
    const glyphs = main.map((slug) => categoryLook(slug).glyph);
    expect(new Set(glyphs).size).toBe(main.length);
  });

  it('category pill: the name in its hue on a neutral chip, never a hue or lime fill (D-233)', async () => {
    await renderWithProviders(<CategoryPill category={biryani} testID="tag" />);
    expect(screen.getByText('Biryani', hidden)).toHaveStyle({ color: categoryHues.coral.text });
    const tag = screen.getByTestId('tag', hidden);
    const style = StyleSheet.flatten(tag.props.style) as { backgroundColor: string };
    expect([colors.light.surfaceRaised, colors.dark.surfaceRaised]).toContain(
      style.backgroundColor,
    );
    expect([colors.light.primary, colors.dark.primary]).not.toContain(style.backgroundColor);
    expect(drawn('pot')).toBe(true);
    expect(drawn('bowl')).toBe(false);
  });

  it('renders nothing without a category', async () => {
    await renderWithProviders(<CategoryPill category={null} testID="tag" />);
    expect(screen.queryByTestId('tag', hidden)).toBeNull();
  });

  it('a plan without a cover shows its stock photo, from the web app (D-231)', async () => {
    await renderWithProviders(
      <PlanCover plan={{ ...event(), coverPhoto: 'biryani' }} testID="c" />,
    );
    const photo = screen.getByTestId('c-photo', hidden);
    expect(JSON.stringify(photo.props.source)).toMatch(/\/covers\/biryani\.webp/);
  });

  it('with no photo: a typographic cover, the title on the category art, no icon (D-233)', async () => {
    await renderWithProviders(<PlanCover plan={event()} showTitle testID="c" />);
    const flat = screen.getByTestId('c-flat', hidden);
    const style = StyleSheet.flatten(flat.props.style) as { backgroundColor: string };
    expect(style.backgroundColor).toBe(categoryHues.coral.art[2]);
    expect(screen.getByText('Biryani crawl', hidden)).toBeOnTheScreen();
    expect(drawn('bowl')).toBe(false);
  });

  it('mystery plans show neither photo nor title, but say they are a mystery plan', async () => {
    await renderWithProviders(
      <PlanCover
        plan={event({ mystery: true, coverPhoto: 'biryani' })}
        showTitle
        size="lg"
        testID="m"
      />,
    );
    expect(screen.getByTestId('m-flat', hidden)).toBeOnTheScreen();
    expect(screen.queryByText('Biryani crawl', hidden)).toBeNull();
    expect(screen.getByText('Mystery plan', hidden)).toBeOnTheScreen();
    expect(
      screen.getByText('The spot is revealed to people pulling up before it starts.', hidden),
    ).toBeOnTheScreen();
  });
});

describe('map pins (D-204)', () => {
  it('a plan pin is a badge in its hue holding the category glyph', async () => {
    await renderWithProviders(<PlanPinBadge category={biryani} mystery={false} />);
    const badge = screen.getByTestId('pin-badge-food', hidden);
    expect(drawn('pot')).toBe(true);
    expect(drawn('lock')).toBe(false);
    const fill = StyleSheet.flatten(
      (badge.children[0] as unknown as { props: { style: StyleProp<ViewStyle> } }).props.style,
    ) as { backgroundColor: string; width: number };
    expect(fill.backgroundColor).toBe(categoryHues.coral.solid);
    expect(fill.width).toBe(34);
  });

  it('a selected pin grows and takes the neutral ink ring, never the lime (D-232)', async () => {
    await renderWithProviders(<PlanPinBadge category={biryani} mystery={false} selected />);
    const badge = screen.getByTestId('pin-badge-food', hidden);
    const fill = StyleSheet.flatten(
      (badge.children[0] as unknown as { props: { style: StyleProp<ViewStyle> } }).props.style,
    ) as { borderColor: string; width: number };
    expect(fill.width).toBe(44);
    expect([colors.light.selected, colors.dark.selected]).toContain(fill.borderColor);
    expect([colors.light.primary, colors.dark.primary]).not.toContain(fill.borderColor);
    const pointer = StyleSheet.flatten(
      (badge.children[1] as unknown as { props: { style: StyleProp<ViewStyle> } }).props.style,
    ) as { borderTopColor: string };
    expect([colors.light.selected, colors.dark.selected]).toContain(pointer.borderTopColor);
  });

  it('mystery plans keep a neutral lock pin, whatever their category', async () => {
    await renderWithProviders(<PlanPinBadge category={biryani} mystery />);
    expect(screen.getByTestId('pin-badge-mystery', hidden)).toBeOnTheScreen();
    expect(drawn('lock')).toBe(true);
    expect(drawn('pot')).toBe(false);
  });

  it('the marker keeps its label for screen readers and stops tracking view changes once drawn', async () => {
    jest.useFakeTimers();
    try {
      await renderWithProviders(
        <PlanMarker
          coordinate={{ latitude: 17.4, longitude: 78.4 }}
          category={biryani}
          mystery={false}
          accessibilityLabel="Biryani crawl, Biryani, Tue 3 Nov"
          testID="marker"
        />,
      );
      const marker = screen.getByTestId('marker', hidden);
      expect(marker.props.accessibilityLabel).toBe('Biryani crawl, Biryani, Tue 3 Nov');
      expect(marker.props.tracksViewChanges).toBe(true);
      await act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(screen.getByTestId('marker', hidden).props.tracksViewChanges).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('clusters are a neutral bubble with the count', async () => {
    await renderWithProviders(<ClusterBubble count={12} />);
    expect(screen.getByText('12', hidden)).toBeOnTheScreen();
    const style = StyleSheet.flatten(screen.getByTestId('cluster-bubble', hidden).props.style) as {
      backgroundColor: string;
    };
    expect([colors.light.surface, colors.dark.surface]).toContain(style.backgroundColor);
  });
});

describe('cards show the category label', () => {
  it('event card: category tag and the name in its label', async () => {
    await renderWithProviders(<EventCard event={event()} onOpen={jest.fn()} />);
    expect(screen.getByTestId('category-Slug0001', hidden)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: /^Biryani crawl, Biryani, / })).toBeOnTheScreen();
  });

  it('mystery cards keep their category to themselves', async () => {
    await renderWithProviders(<EventCard event={event({ mystery: true })} onOpen={jest.fn()} />);
    expect(screen.queryByTestId('category-Slug0001', hidden)).toBeNull();
  });
});

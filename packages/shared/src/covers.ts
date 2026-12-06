import { type CategoryKind, type CategoryLike, categoryKind } from './categories';

/**
 * Stock cover photos (D-231): real, licensed photos (Pexels License, credited in
 * `apps/web/public/covers/CREDITS.md`) served by the web app at `/covers/<name>.webp`, 800 × 600. A plan without
 * a cover of its own shows its category's photo, and a host can pick any of them on Plot instead of uploading one.
 * They replace the generated gradient-and-icon artwork; a plan only falls back to its title on a flat colour when
 * no photo fits or the photo fails to load.
 */
export const COVER_PHOTOS = [
  'art',
  'badminton',
  'biryani',
  'board-games',
  'books',
  'cafe',
  'chai',
  'climbing',
  'cooking',
  'cricket',
  'cycling',
  'dance',
  'football',
  'gaming',
  'heritage',
  'live-music',
  'meetup',
  'movies',
  'music-jam',
  'pets',
  'photography',
  'plants',
  'pottery',
  'run',
  'standup',
  'street-food',
  'theatre',
  'trek',
  'volunteering',
  'yoga',
] as const;
export type CoverPhotoName = (typeof COVER_PHOTOS)[number];

/** The seeded taxonomy (every interest the migrations add), slug by slug. */
const BY_SLUG: Readonly<Record<string, CoverPhotoName>> = {
  chai: 'chai',
  biryani: 'biryani',
  cafes: 'cafe',
  'street-food': 'street-food',
  cooking: 'cooking',
  running: 'run',
  cycling: 'cycling',
  trekking: 'trek',
  badminton: 'badminton',
  cricket: 'cricket',
  football: 'football',
  yoga: 'yoga',
  climbing: 'climbing',
  'board-games': 'board-games',
  quiz: 'board-games',
  gaming: 'gaming',
  'live-music': 'live-music',
  standup: 'standup',
  movies: 'movies',
  books: 'books',
  theatre: 'theatre',
  'heritage-walks': 'heritage',
  photography: 'photography',
  art: 'art',
  pottery: 'pottery',
  dance: 'dance',
  'music-jams': 'music-jam',
  tech: 'meetup',
  startups: 'meetup',
  languages: 'cafe',
  volunteering: 'volunteering',
  pets: 'pets',
  plants: 'plants',
  // Interests added with migration 0021, by the closest photo.
  coffee: 'cafe',
  desserts: 'cafe',
  brunch: 'cafe',
  baking: 'cooking',
  'new-restaurants': 'biryani',
  gym: 'run',
  walks: 'trek',
  swimming: 'run',
  tennis: 'badminton',
  pickleball: 'badminton',
  'table-tennis': 'badminton',
  basketball: 'football',
  volleyball: 'football',
  skating: 'cycling',
  'martial-arts': 'yoga',
  camping: 'trek',
  'road-trips': 'trek',
  'bike-rides': 'cycling',
  meditation: 'yoga',
  chess: 'board-games',
  'card-games': 'board-games',
  bowling: 'gaming',
  'escape-rooms': 'board-games',
  karaoke: 'music-jam',
  concerts: 'live-music',
  museums: 'heritage',
  festivals: 'live-music',
  'open-mics': 'standup',
  anime: 'gaming',
  travel: 'trek',
  writing: 'books',
  crafts: 'pottery',
  singing: 'music-jam',
  filmmaking: 'movies',
  design: 'art',
  fashion: 'photography',
  investing: 'meetup',
  'public-speaking': 'standup',
  science: 'meetup',
  networking: 'meetup',
  'study-groups': 'books',
  spirituality: 'yoga',
  sustainability: 'volunteering',
  birdwatching: 'trek',
  stargazing: 'trek',
  wellness: 'yoga',
};

/** Slugs of every seeded interest (the migrations' taxonomy), for checks that each one has its own look. */
export const SEEDED_INTEREST_SLUGS: readonly string[] = Object.keys(BY_SLUG);

/** Interests admins add later: the photo for their kind of plan; `other` has none (the title-on-colour look). */
const BY_KIND: Readonly<Record<CategoryKind, CoverPhotoName | null>> = {
  food: 'chai',
  games: 'board-games',
  learning: 'books',
  water: 'trek',
  outdoors: 'trek',
  wellness: 'yoga',
  sport: 'run',
  creative: 'art',
  other: null,
};

export function isCoverPhotoName(value: unknown): value is CoverPhotoName {
  return typeof value === 'string' && (COVER_PHOTOS as readonly string[]).includes(value);
}

/** The stock photo for a category (an interest, or its slug); null when none fits. */
export function coverPhotoFor(
  category: CategoryLike | string | null | undefined,
): CoverPhotoName | null {
  if (!category) return null;
  const slug = typeof category === 'string' ? category : category.slug;
  const exact = slug ? BY_SLUG[slug] : undefined;
  return exact ?? BY_KIND[categoryKind(category)];
}

/** Where a stock photo is served, under the web origin (no trailing slash needed). */
export function coverPhotoUrl(webOrigin: string, name: CoverPhotoName): string {
  return `${webOrigin.replace(/\/+$/, '')}/covers/${name}.webp`;
}

/**
 * A short list for the Plot picker: the category's own photo first, then the others of the same kind of plan,
 * then the rest in a fixed order; `count` long.
 */
export function suggestedCoverPhotos(
  category: CategoryLike | string | null | undefined,
  count = 8,
): CoverPhotoName[] {
  const own = coverPhotoFor(category);
  const kind = category ? categoryKind(category) : null;
  const sameKind = kind
    ? Object.entries(BY_SLUG)
        .filter(([slug]) => categoryKind(slug) === kind)
        .map(([, name]) => name)
    : [];
  const ordered = [own, ...sameKind, ...COVER_PHOTOS].filter(
    (n): n is CoverPhotoName => n !== null,
  );
  return [...new Set(ordered)].slice(0, count);
}

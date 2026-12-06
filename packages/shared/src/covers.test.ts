import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COVER_PHOTOS,
  coverPhotoFor,
  SEEDED_INTEREST_SLUGS,
  coverPhotoUrl,
  isCoverPhotoName,
  suggestedCoverPhotos,
} from './covers';

const SEEDED = [
  'chai',
  'biryani',
  'cafes',
  'street-food',
  'cooking',
  'running',
  'cycling',
  'trekking',
  'badminton',
  'cricket',
  'football',
  'yoga',
  'climbing',
  'board-games',
  'quiz',
  'gaming',
  'live-music',
  'standup',
  'movies',
  'books',
  'theatre',
  'heritage-walks',
  'photography',
  'art',
  'pottery',
  'dance',
  'music-jams',
  'tech',
  'startups',
  'languages',
  'volunteering',
  'pets',
  'plants',
  'coffee',
  'desserts',
  'brunch',
  'baking',
  'new-restaurants',
  'gym',
  'walks',
  'swimming',
  'tennis',
  'pickleball',
  'table-tennis',
  'basketball',
  'volleyball',
  'skating',
  'martial-arts',
  'camping',
  'road-trips',
  'bike-rides',
  'meditation',
  'chess',
  'card-games',
  'bowling',
  'escape-rooms',
  'karaoke',
  'concerts',
  'museums',
  'festivals',
  'open-mics',
  'anime',
  'travel',
  'writing',
  'crafts',
  'singing',
  'filmmaking',
  'design',
  'fashion',
  'investing',
  'public-speaking',
  'science',
  'networking',
  'study-groups',
  'spirituality',
  'sustainability',
  'birdwatching',
  'stargazing',
  'wellness',
];

describe('stock cover photos (D-231)', () => {
  it('has a photo for every seeded interest', () => {
    for (const slug of SEEDED) expect(coverPhotoFor({ slug }), slug).not.toBeNull();
  });

  it('lists exactly the seeded interests (D-232)', () => {
    expect([...SEEDED_INTEREST_SLUGS].sort()).toEqual([...SEEDED].sort());
  });

  it('maps the obvious ones to their own photo', () => {
    expect(coverPhotoFor({ slug: 'biryani', category: 'food' })).toBe('biryani');
    expect(coverPhotoFor('heritage-walks')).toBe('heritage');
    expect(coverPhotoFor({ slug: 'music-jams' })).toBe('music-jam');
  });

  it('falls back to the kind of plan for interests added later, and to none', () => {
    expect(coverPhotoFor({ slug: 'x', name: { en: 'Kayaking' } })).toBe('trek');
    expect(coverPhotoFor({ slug: 'x', name: { en: 'Chess club' } })).toBe('board-games');
    expect(coverPhotoFor({ slug: 'x', name: { en: 'Something new' } })).toBeNull();
    expect(coverPhotoFor(null)).toBeNull();
    expect(coverPhotoFor(undefined)).toBeNull();
  });

  it('builds the URL under the web origin', () => {
    expect(coverPhotoUrl('https://touchgrass.app/', 'chai')).toBe(
      'https://touchgrass.app/covers/chai.webp',
    );
    expect(coverPhotoUrl('http://localhost:3000', 'run')).toBe(
      'http://localhost:3000/covers/run.webp',
    );
  });

  it('suggests the own photo first, then the same kind, no repeats', () => {
    const list = suggestedCoverPhotos({ slug: 'biryani', category: 'food' });
    expect(list).toHaveLength(8);
    expect(list[0]).toBe('biryani');
    expect(list.slice(1, 4)).toEqual(expect.arrayContaining(['chai', 'cafe']));
    expect(new Set(list).size).toBe(list.length);
    expect(suggestedCoverPhotos(null, 4)).toEqual(COVER_PHOTOS.slice(0, 4));
  });

  it('recognises names', () => {
    expect(isCoverPhotoName('chai')).toBe(true);
    expect(isCoverPhotoName('nope')).toBe(false);
    expect(isCoverPhotoName(3)).toBe(false);
  });

  it('every name has its file and credit on the web app', () => {
    const dir = join(__dirname, '../../../apps/web/public/covers');
    const files = readdirSync(dir).filter((f) => f.endsWith('.webp'));
    expect(files.map((f) => f.replace(/\.webp$/, '')).sort()).toEqual([...COVER_PHOTOS].sort());
  });
});

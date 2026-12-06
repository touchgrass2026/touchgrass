// Plan cover photos (D-231): downloads the Pexels originals listed in apps/web/public/covers/CREDITS.md and writes
// apps/web/public/covers/<name>.webp, 800 × 600 (4:3, cropped around the busiest part of the photo). The app loads
// them by URL from the web origin; they are never bundled. Re-run after changing the list, and keep the names in
// step with packages/shared/src/covers.ts.
//
//   node apps/mobile/scripts/landing-shots/covers.mjs      (from the repo root; sharp comes from apps/api)
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../../..');
const sharp = createRequire(join(root, 'apps/api/package.json'))('sharp');
const out = join(root, 'apps/web/public/covers');
mkdirSync(out, { recursive: true });

/** Cover name → Pexels photo id (CREDITS.md has the page and photographer for each). */
const COVERS = {
  art: 8382228,
  badminton: 12969082,
  biryani: 28674660,
  'board-games': 33639673,
  books: 8764373,
  cafe: 4307787,
  chai: 11413997,
  climbing: 6701735,
  cooking: 4349791,
  cricket: 13509977,
  cycling: 33430506,
  dance: 16583021,
  football: 3361471,
  gaming: 7862414,
  heritage: 5615112,
  'live-music': 15583331,
  meetup: 5256526,
  movies: 6521574,
  'music-jam': 10901755,
  pets: 8574738,
  photography: 16591972,
  plants: 9721352,
  pottery: 6611271,
  run: 15804623,
  standup: 10078868,
  'street-food': 34270741,
  theatre: 713149,
  trek: 6125822,
  volunteering: 39038090,
  yoga: 18364977,
};

/** Where to crop when the busiest part of the photo is not the subject (D-232: the carrom board, not the window). */
const POSITION = { 'board-games': 'south' };

let total = 0;
for (const [name, id] of Object.entries(COVERS)) {
  const res = await fetch(`https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?w=1600`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const image = Buffer.from(await res.arrayBuffer());
  const info = await sharp(image)
    .rotate()
    .resize({
      width: 800,
      height: 600,
      fit: 'cover',
      position: POSITION[name] ?? sharp.strategy.attention,
    })
    .webp({ quality: 72, effort: 6 })
    .toFile(join(out, `${name}.webp`));
  total += info.size;
  console.log(`covers/${name}.webp`, info.width, info.height, info.size);
}
console.log('total', total);

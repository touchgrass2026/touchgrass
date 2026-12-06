// Rebuilds the dev seed's portrait avatars (D-233): square crops of the Pexels portraits credited in
// apps/api/src/seed/faces/CREDITS.md, 480 px WebP. Run from apps/api: node scripts/seed-faces.mjs
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const pexels = (id, w = 1600) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;
// Member number → photo id and the face's centre (x, y) and side, as shares of the photo's width/height.
const FACES = {
  1: { id: 18054916, crop: [0.4, 0.25, 0.5] },
  2: { id: 33271170, crop: [0.6, 0.25, 0.18] },
  3: { id: 13156306, crop: [0.52, 0.19, 0.45] },
  4: { id: 34643805, crop: [0.53, 0.42, 0.3] },
  5: { id: 15602468, crop: [0.5, 0.2, 0.65] },
  6: { id: 19425131, crop: [0.45, 0.24, 0.8] },
  7: { id: 5151189, crop: [0.55, 0.38, 0.6] },
  8: { id: 15889864, crop: [0.58, 0.43, 0.22] },
};

for (const [n, { id, crop }] of Object.entries(FACES)) {
  const res = await fetch(pexels(id));
  if (!res.ok) throw new Error(`${String(id)}: ${String(res.status)}`);
  const image = Buffer.from(await res.arrayBuffer());
  const meta = await sharp(image).metadata();
  const [cx, cy, s] = crop;
  const side = Math.round(s * meta.width);
  const left = Math.max(0, Math.min(meta.width - side, Math.round(cx * meta.width - side / 2)));
  const top = Math.max(0, Math.min(meta.height - side, Math.round(cy * meta.height - side / 2)));
  const out = await sharp(image)
    .extract({ left, top, width: side, height: side })
    .resize(480, 480)
    .webp({ quality: 78 })
    .toBuffer();
  await writeFile(new URL(`../src/seed/faces/${n}.webp`, import.meta.url), out);
  console.log(`face ${n}: ${String(out.length)} bytes`);
}

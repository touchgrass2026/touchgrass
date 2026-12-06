import { LIMITS } from '@touchgrass/shared';
import { readFile } from 'node:fs/promises';
import { inArray } from 'drizzle-orm';
import { uuidv7 } from 'uuidv7';
import type { ObjectStorage } from '../adapters/storage/storage.port.js';
import type { Tx } from '../infra/database/database.module.js';
import { mediaAssets, profilePhotos, type VariantKeys } from '../infra/database/schema/index.js';
import { renderVariant } from '../modules/media/media.processor.js';

export interface MediaSeedSummary {
  profilePhotos: number;
}

interface Rendered {
  sm: Buffer;
  md: Buffer;
  lg: Buffer;
  width: number;
  height: number;
}

/** How many seed members have a portrait (`faces/1.webp` … `faces/8.webp`, D-233). */
export const SEED_FACES = 8;

/** Renders a seed portrait into the three webp sizes, or null when its file is missing. */
async function renderFace(face: number): Promise<Rendered | null> {
  let image: Buffer;
  try {
    // Read from the source tree in both `src` (tests) and `dist` (the built seed CLI).
    image = await readFile(new URL(`../../src/seed/faces/${String(face)}.webp`, import.meta.url));
  } catch {
    return null;
  }
  const [sm, md, lg] = await Promise.all(
    LIMITS.imageSizes.map((size) => renderVariant(image, size)),
  );
  if (!sm || !md || !lg) return null;
  return { sm: sm.buffer, md: md.buffer, lg: lg.buffer, width: lg.width, height: lg.height };
}

/** Stores rendered art as its own ready asset (own files), like an upload after processing. */
async function storeArt(
  tx: Tx,
  storage: ObjectStorage,
  art: Rendered,
  purpose: 'profile_photo',
  ownerUserId: string | null,
  now: Date,
): Promise<string> {
  const id = uuidv7();
  const keys: VariantKeys = {
    sm: `media/${id}/sm.webp`,
    md: `media/${id}/md.webp`,
    lg: `media/${id}/lg.webp`,
  };
  await Promise.all([
    storage.put(keys.sm, art.sm, 'image/webp'),
    storage.put(keys.md, art.md, 'image/webp'),
    storage.put(keys.lg, art.lg, 'image/webp'),
  ]);
  await tx.insert(mediaAssets).values({
    id,
    ownerUserId,
    purpose,
    originalKey: `generated/${id}`,
    contentType: 'image/webp',
    declaredBytes: art.lg.length,
    status: 'ready',
    width: art.width,
    height: art.height,
    variantKeys: keys,
    moderationLabels: [],
    processedAt: now,
  });
  return id;
}

/**
 * Pictures for the demo data (D-233): seed members #1 to #8 get a real portrait (licensed, see
 * `faces/CREDITS.md`); everyone else has no photo and shows two initials on a tint, as a real member without one
 * does. Plans and crews get no drawn cover (D-231): without an upload they show their category's stock photo.
 * Idempotent (only fills what is missing); skipped when no storage is configured.
 */
export async function seedMedia(
  tx: Tx,
  opts: { storage?: ObjectStorage; faces: { userId: string; face: number }[] },
): Promise<MediaSeedSummary> {
  const summary: MediaSeedSummary = { profilePhotos: 0 };
  const { storage } = opts;
  if (!storage || opts.faces.length === 0) return summary;
  const now = new Date();
  const withPhoto = new Set(
    (
      await tx
        .select({ userId: profilePhotos.userId })
        .from(profilePhotos)
        .where(
          inArray(
            profilePhotos.userId,
            opts.faces.map((f) => f.userId),
          ),
        )
    ).map((r) => r.userId),
  );
  for (const { userId, face } of opts.faces) {
    if (withPhoto.has(userId)) continue;
    const art = await renderFace(face);
    if (!art) continue;
    const mediaId = await storeArt(tx, storage, art, 'profile_photo', userId, now);
    await tx
      .insert(profilePhotos)
      .values({ id: uuidv7(), userId, mediaAssetId: mediaId, position: 0 }); // only people without a photo get here
    summary.profilePhotos += 1;
  }
  return summary;
}

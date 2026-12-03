import { type CoverPhotoName, coverPhotoUrl, type MediaVariants } from '@touchgrass/shared';
import { readAppEnvironment } from '../../config';

let origin: string | null = null;

/** Where a stock cover photo is served (D-231): `<web origin>/covers/<name>.webp`, never bundled in the app. */
export function stockCoverUrl(name: CoverPhotoName): string {
  origin ??= readAppEnvironment().webUrl;
  return coverPhotoUrl(origin, name);
}

/** What a plan shows as its picture, best first: its own upload, else its stock photo; null for neither. */
export function coverUri(
  plan: { cover: MediaVariants | null; coverPhoto?: CoverPhotoName | null; mystery?: boolean },
  size: 'sm' | 'md' | 'lg' = 'md',
): string | null {
  if (plan.mystery) return null;
  if (plan.cover) return plan.cover[size];
  return plan.coverPhoto ? stockCoverUrl(plan.coverPhoto) : null;
}

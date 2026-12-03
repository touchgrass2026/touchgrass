import {
  type CategoryLike,
  type CoverPhotoName,
  coverPhotoFor,
  isCoverPhotoName,
} from '@touchgrass/shared';

/**
 * The stock photo a plan shows when it has no uploaded cover (D-231): the host's pick, else its category's own.
 * None when there is an uploaded cover, and none for mystery plans: the photo would give the activity away.
 */
export function stockCover(
  core: { coverMediaId: string | null; coverPhoto: string | null; mystery: boolean },
  category: CategoryLike | null | undefined,
): CoverPhotoName | null {
  if (core.coverMediaId || core.mystery) return null;
  if (isCoverPhotoName(core.coverPhoto)) return core.coverPhoto;
  return coverPhotoFor(category);
}

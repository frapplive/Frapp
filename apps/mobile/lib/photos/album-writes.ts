import type { useUpdatePhotoAlbum } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { PHOTOS_WRITE_FAILED, photosFailure } from "@repo/validation";

/**
 * Rename an album, for the name sheet (`components/roles/name-sheet.tsx`):
 * `null` once renamed, else the sentence to say under the field. Photos'
 * long press and the album's ⋯ both send it (#6263).
 */
export async function renameAlbum(
  update: Pick<ReturnType<typeof useUpdatePhotoAlbum>, "mutateAsync">,
  id: string,
  title: string,
): Promise<string | null> {
  try {
    await update.mutateAsync({ id, title });
    return null;
  } catch (error) {
    return photosFailure(
      PHOTOS_WRITE_FAILED.rename,
      errorCopy(error, undefined, { serverWritesForMembers: true }),
    );
  }
}

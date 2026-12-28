import { CAMERA_ROLL_NAME, type SavablePhoto } from "@/lib/save-photos";
import { useSavePhotos } from "@/lib/use-save-photos";
import type { PhotoAction } from "@repo/ui/phone/photo-viewer";
import { tellAs } from "@repo/ui/phone/toast";

const tell = tellAs("photo-save: line");

/** `useSavePhotos`, saying how each save went in this app's toasts. */
export const usePhotoSaver = () => useSavePhotos(tell);

/**
 * Save, the main button of a photo viewer's bar (`PhotoViewer` `actions`):
 * the action the chat, album and task viewers all have (#6770;
 * `spec/behavior/photos.md` § What a member sees and does, "Saving to the
 * phone"). None on a build without the media library. It is busy while its
 * save runs.
 */
export function savePhotoAction(
  saver: ReturnType<typeof usePhotoSaver>,
  /** What the save is keyed by in `useSavePhotos`: the photo shown. */
  saveKey: string | null,
  photos: readonly SavablePhoto[],
): PhotoAction | null {
  if (!saver.available || saveKey === null || photos.length === 0) return null;
  return {
    main: true,
    symbol: "download",
    label: `Save to ${CAMERA_ROLL_NAME}`,
    track: "Save photo",
    busy: saver.saving.has(saveKey),
    onPress: () => void saver.save(saveKey, photos),
  };
}

import { useTaskPhotoUrl, type LiveTaskPhoto } from "@repo/hooks";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { useSavePhotos } from "@/lib/use-save-photos";
import { useCopyImageAction } from "../ui/copy-image";
import { PhotoPages, type PhotoPage } from "../ui/photo-pages";
import { PhotoSaveLine, savePhotoAction } from "../ui/photo-save";

/** A task photo's place in the image cache, so its link's signature is no part of it. */
const cacheKeyOf = (photo: LiveTaskPhoto) => `task-photo:${photo.id}`;

/**
 * A task's handed-in photos full screen on the phone (#6770), in the frame
 * chat's and an album's photos open in (`ui/photo-pages.tsx`): the task's
 * title, "2 of 3", Copy Image (#8634) and Save to the camera roll in the
 * glass bar, and the line that says how a save went (`spec/behavior/photos.md` § What a member sees
 * and does, "Saving to the phone").
 *
 * Each page draws the link the task read signed with it. The photo shown
 * draws `useTaskPhotoUrl`'s, the one its thumbnail already holds, which is
 * fresh even when the read's link has gone stale or the read had none; the
 * frame tries a page again once its link changes.
 */
export function TaskPhotoViewer({
  taskId,
  title,
  photos,
  openId,
  onShow,
  onClose,
}: {
  taskId: string;
  title: string;
  photos: readonly LiveTaskPhoto[];
  /** The photo shown, or null while the viewer is closed. */
  openId: string | null;
  onShow: (id: string) => void;
  onClose: () => void;
}) {
  const saver = useSavePhotos();
  const shown = openId
    ? (photos.find((photo) => photo.id === openId) ?? null)
    : null;
  const shownUrl = useTaskPhotoUrl(taskId, shown).data;
  const total = photos.length;
  const urlOf = (photo: LiveTaskPhoto) =>
    (photo.id === shown?.id ? shownUrl : undefined) ?? photo.url ?? "";
  const pages: PhotoPage[] = photos.map((photo, at) => ({
    id: photo.id,
    label: TASK_PAGE_WORDS.proofPhoto(at + 1, total),
    original: { uri: urlOf(photo), cacheKey: cacheKeyOf(photo) },
    preview: null,
  }));
  const saveKey = shown ? `task-photo:${shown.id}` : null;
  const shownLink = shown ? urlOf(shown) : "";
  const copy = useCopyImageAction(
    shown && shownLink ? { id: shown.id, url: shownLink } : null,
  );
  const save = savePhotoAction(
    saver,
    shownLink ? saveKey : null,
    shown && shownLink ? [{ id: shown.id, url: shownLink }] : [],
  );
  return (
    <PhotoPages
      pages={pages}
      openId={openId}
      onShow={onShow}
      onClose={onClose}
      title={title}
      actions={[copy, save].filter((action) => action !== null)}
      note={<PhotoSaveLine state={saveKey ? saver.stateFor(saveKey) : null} />}
    />
  );
}

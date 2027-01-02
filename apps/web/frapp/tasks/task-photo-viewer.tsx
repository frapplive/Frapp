"use client";

import { useTaskPhotoUrl, type LiveTaskPhoto } from "@repo/hooks";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { useCopyImage } from "../ui/copy-image";
import { useSaveFile } from "../ui/save-file";
import { PhotoViewer } from "@repo/ui/web/photo-viewer";

/** Marks a task photo's thumbnail with its id, so closing can find it. */
export const TASK_PHOTO_ATTRIBUTE = "data-task-photo";

/**
 * A task's photos opened large (#6770), in the shared `PhotoViewer` chat's
 * and an album's photos open in: the task's title, Copy Image (#8634) and
 * Download in the top bar. The photo shown draws `useTaskPhotoUrl`'s link, the one its
 * thumbnail already holds; the others draw as each is shown.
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
  const photo = photos.find(({ id }) => id === openId) ?? null;
  const total = photos.length;
  const { data: link, isError } = useTaskPhotoUrl(taskId, photo);
  const copy = useCopyImage(link ?? null);
  const save = useSaveFile({
    link: link ?? null,
    name: "task-photo",
  });

  return (
    <PhotoViewer
      photos={photos.map((each, place) => ({
        id: each.id,
        label: TASK_PAGE_WORDS.proofPhoto(place + 1, total),
        original: each.id === openId ? (link ?? null) : null,
        broken: each.id === openId && !link && isError,
      }))}
      openId={openId}
      onShow={onShow}
      onClose={onClose}
      title={title}
      tileAttribute={TASK_PHOTO_ATTRIBUTE}
      actions={[...(copy ? [copy] : []), save]}
    />
  );
}

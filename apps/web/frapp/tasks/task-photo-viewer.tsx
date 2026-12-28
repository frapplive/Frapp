"use client";

import { useState } from "react";
import { viewableImageExtension } from "@repo/chat-core/attachments";
import { useTaskPhotoUrl, type LiveTaskPhoto } from "@repo/hooks";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { PHOTOS_COPY } from "@repo/validation";
import { downloadBlob } from "../download";
import { useCopyImage } from "../ui/copy-image";
import { PhotoViewer } from "@repo/ui/web/photo-viewer";
import { errorToast } from "@repo/ui/web/toast";

/** Marks a task photo's thumbnail with its id, so closing can find it. */
export const TASK_PHOTO_ATTRIBUTE = "data-task-photo";

/**
 * Saves a task photo as a file, for this viewer and today's
 * (`components/tasks/task-photo.tsx`). Its signed link is served inline, not
 * as an attachment, so following it would only open a tab: the bytes are
 * fetched and saved under an image type's own extension, never a name a
 * member typed. When that can't happen (an expired link, a blocked fetch,
 * not an image) the photo opens in a tab, where the browser's Save Image
 * works. That tab opens after the fetch, outside the press, so a popup
 * blocker may refuse it: false then, for the caller to say so.
 */
async function downloadTaskPhoto(link: string): Promise<boolean> {
  try {
    const response = await fetch(link);
    if (!response.ok) throw new Error(String(response.status));
    const blob = await response.blob();
    const extension = viewableImageExtension(blob.type);
    if (!extension) throw new Error("not an image");
    downloadBlob(blob, `task-photo.${extension}`);
    return true;
  } catch {
    // Without `noopener`, so a refused tab reads as null; it is cut off
    // from this page once it opens.
    const tab = window.open(link, "_blank");
    if (!tab) return false;
    tab.opener = null;
    return true;
  }
}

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
  const [saving, setSaving] = useState(false);

  async function download() {
    if (!link || saving) return;
    setSaving(true);
    try {
      if (!(await downloadTaskPhoto(link))) {
        errorToast({ line: TASK_PAGE_WORDS.downloadFailed });
      }
    } finally {
      setSaving(false);
    }
  }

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
      actions={[
        ...(copy ? [copy] : []),
        {
          symbol: "download",
          label: PHOTOS_COPY.download,
          busy: !link || saving,
          onPress: () => void download(),
        },
      ]}
    />
  );
}

"use client";

import { useState } from "react";
import { viewableImageExtension } from "@repo/chat-core/attachments";
import { useTaskPhotoUrl, type LiveTaskPhoto } from "@repo/hooks";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { PHOTOS_COPY } from "@repo/validation";
import { downloadBlob } from "../download";
import { CopyImageButton } from "../ui/copy-image-button";
import { IconButton } from "../ui/icon-button";
import { MediaViewer } from "../ui/media-viewer";
import { S } from "../ui/symbol";
import { errorToast } from "../ui/toast";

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
export async function downloadTaskPhoto(link: string): Promise<boolean> {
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
 * A task's photos opened large (#6770), in the shared `MediaViewer` chat's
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
  const index = openId ? photos.findIndex((photo) => photo.id === openId) : -1;
  const photo = index === -1 ? null : photos[index]!;
  const total = photos.length;
  const link = useTaskPhotoUrl(taskId, photo).data;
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
    <MediaViewer
      items={photos.map((each, place) => ({
        id: each.id,
        src: place === index ? (link ?? null) : null,
        alt: TASK_PAGE_WORDS.proofPhoto(place + 1, total),
      }))}
      index={index === -1 ? null : index}
      onIndex={(place) => onShow(photos[place]!.id)}
      onClose={onClose}
      label={TASK_PAGE_WORDS.proofPhoto(index + 1, total)}
      tileAttribute={TASK_PHOTO_ATTRIBUTE}
      lead={
        <div className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold">
          {title}
        </div>
      }
      actions={
        <>
          <CopyImageButton url={link ?? null} />
          <IconButton
            label={PHOTOS_COPY.download}
            disabled={!link || saving}
            onClick={() => void download()}
          >
            <S.download aria-hidden="true" />
          </IconButton>
        </>
      }
    />
  );
}

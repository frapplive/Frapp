"use client";

import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { viewableImageExtension } from "@repo/chat-core/attachments";
import { useTaskPhotoUrl, type LiveTaskPhoto } from "@repo/hooks";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { CONTROL_WORDS, MESSAGE_WORDS, PHOTOS_COPY } from "@repo/validation";
import { downloadBlob } from "../download";
import { IconButton } from "../ui/icon-button";
import { toast } from "../ui/toast";
import { Viewer, ViewerClose } from "../ui/viewer";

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
 * A task's photos opened large (#6770), in the `Viewer` chat's and an
 * album's photos open in: the task's title, which one of how many,
 * Download and the close in the top bar, and arrows at the sides that wrap
 * at the ends, as the chat viewer's do. The photo shown draws
 * `useTaskPhotoUrl`'s link, the one its thumbnail already holds.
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
  // What it showed last, for closing: by then nothing is open.
  const shown = useRef<string | null>(null);
  const showing = photo?.id ?? null;
  useEffect(() => {
    if (showing) shown.current = showing;
  }, [showing]);

  function step(delta: -1 | 1) {
    if (index === -1 || total < 2) return;
    onShow(photos[(index + delta + total) % total]!.id);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      step(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      step(1);
    }
  }

  async function download() {
    if (!link || saving) return;
    setSaving(true);
    try {
      if (!(await downloadTaskPhoto(link))) {
        toast({ line: TASK_PAGE_WORDS.downloadFailed });
      }
    } finally {
      setSaving(false);
    }
  }

  const name = TASK_PAGE_WORDS.proofPhoto(index + 1, total);
  return (
    <Viewer
      open={photo !== null}
      onClose={onClose}
      label={name}
      onKeyDown={onKeyDown}
      // Back to the thumbnail of the photo it was showing, which may not be
      // the one that opened it, beside that one.
      returnFocus={(opener) =>
        shown.current
          ? (opener?.parentElement?.querySelector<HTMLElement>(
              `[${TASK_PHOTO_ATTRIBUTE}="${shown.current}"]`,
            ) ?? null)
          : null
      }
    >
      {photo ? (
        <>
          <header className="fr:flex fr:shrink-0 fr:items-center fr:gap-3 fr:pt-3.5 fr:pr-3.5 fr:pl-5">
            <div className="fr:min-w-0 fr:flex-1 fr:truncate fr:text-body fr:font-semibold">
              {title}
            </div>
            {total > 1 ? (
              <span className="fr:mr-2 fr:text-meta fr:text-text-muted fr:tabular-nums">
                {MESSAGE_WORDS.photoPlace(index + 1, total)}
              </span>
            ) : null}
            <IconButton
              label={PHOTOS_COPY.download}
              disabled={!link || saving}
              onClick={() => void download()}
            >
              <Download aria-hidden="true" />
            </IconButton>
            <ViewerClose asChild>
              <IconButton label={CONTROL_WORDS.close}>
                <X aria-hidden="true" />
              </IconButton>
            </ViewerClose>
          </header>
          <div className="fr:flex fr:min-h-0 fr:flex-1 fr:items-center fr:gap-4.5 fr:px-4.5 fr:py-3.5">
            {total > 1 ? (
              <IconButton
                label={MESSAGE_WORDS.previousPhoto}
                onClick={() => step(-1)}
              >
                <ChevronLeft aria-hidden="true" />
              </IconButton>
            ) : null}
            <div className="fr:flex fr:size-full fr:min-w-0 fr:items-center fr:justify-center">
              {link ? (
                // A signed link on the storage origin, not a Next image asset.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={photo.id}
                  src={link}
                  alt={name}
                  className="fr:block fr:max-h-full fr:max-w-full fr:rounded-tile fr:object-contain"
                />
              ) : null}
            </div>
            {total > 1 ? (
              <IconButton
                label={MESSAGE_WORDS.nextPhoto}
                onClick={() => step(1)}
              >
                <ChevronRight aria-hidden="true" />
              </IconButton>
            ) : null}
          </div>
        </>
      ) : null}
    </Viewer>
  );
}

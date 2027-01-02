"use client";

import { useState } from "react";
import { viewableImageExtension } from "@repo/chat-core/attachments";
import { TASK_PAGE_WORDS } from "@repo/hooks/use-task-page";
import { PHOTOS_COPY } from "@repo/validation";
import type { PhotoAction } from "@repo/ui/web/photo-viewer";
import { errorToast } from "@repo/ui/web/toast";
import { downloadBlob } from "../download";

/**
 * Saves a photo as a file. Its signed link is served inline, not as an
 * attachment, so following it would only open a tab: the bytes are fetched
 * and saved under an image type's own extension, never a name a member typed.
 * When that can't happen (an expired link, a blocked fetch, not an image) the
 * photo opens in a tab, where the browser's Save Image works. That tab opens
 * after the fetch, outside the press, so a popup blocker may refuse it: false
 * then, for the caller to say so.
 */
async function savePhoto(link: string, name: string): Promise<boolean> {
  try {
    const response = await fetch(link);
    if (!response.ok) throw new Error(String(response.status));
    const blob = await response.blob();
    const extension = viewableImageExtension(blob.type);
    if (!extension) throw new Error("not an image");
    downloadBlob(blob, `${name}.${extension}`);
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
 * Download in a photo viewer's top bar, beside Copy Image (`useCopyImage`).
 * Busy while the photo is saved, and until its link is read.
 */
export function useSavePhoto(link: string | null, name: string): PhotoAction {
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!link || saving) return;
    setSaving(true);
    try {
      if (!(await savePhoto(link, name))) {
        errorToast({ line: TASK_PAGE_WORDS.downloadFailed });
      }
    } finally {
      setSaving(false);
    }
  };
  return {
    symbol: "download",
    label: PHOTOS_COPY.download,
    busy: !link || saving,
    onPress: () => void save(),
  };
}

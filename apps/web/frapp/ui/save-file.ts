"use client";

import { useState } from "react";
import { viewableImageExtension } from "@repo/chat-core/attachments";
import { RESOURCES_WORDS } from "@repo/hooks/resources-view";
import { PHOTOS_COPY } from "@repo/validation";
import type { PhotoAction } from "@repo/ui/web/photo-viewer";
import { errorToast } from "@repo/ui/web/toast";
import { downloadBlob } from "../download";

/** What a viewer shows is a photo or a PDF. */
const extensionOf = ({ type }: Blob): string | null =>
  type === "application/pdf" ? "pdf" : viewableImageExtension(type);

type Signed = {
  /** The link the file was opened by. */
  link: string;
  /** Signs another as Download is pressed, since that one runs out. */
  freshLink?: () => Promise<string | null>;
  /** What it is saved as, before its extension. */
  name: string;
};

/**
 * Saves a file as a file. Its signed link is served inline, not as an
 * attachment, so following it would only open a tab: the bytes are fetched
 * and saved under their type's own extension, never a name a member typed.
 * When the page can't fetch them, or can't name them, the file opens in a tab,
 * where the browser's own Save works. False when it can't be had, for the
 * caller to say so: its link has run out, or a popup blocker refused the tab,
 * which opens after the fetch and so outside the press.
 */
async function saveFile({ link, freshLink, name }: Signed): Promise<boolean> {
  const from = (await freshLink?.().catch(() => null)) ?? link;
  try {
    const response = await fetch(from);
    if (!response.ok) return false;
    const blob = await response.blob();
    const extension = extensionOf(blob);
    if (!extension) throw new Error("not a photo or a PDF");
    downloadBlob(blob, `${name}.${extension}`);
    return true;
  } catch {
    // Without `noopener`, so a refused tab reads as null; it is cut off
    // from this page once it opens.
    const tab = window.open(from, "_blank");
    if (!tab) return false;
    tab.opener = null;
    return true;
  }
}

/**
 * Download in a viewer's top bar, beside Copy Image (`useCopyImage`). Busy
 * while the file is saved, and until its link is read.
 */
export function useSaveFile({
  link,
  ...signed
}: Omit<Signed, "link"> & { link: string | null }): PhotoAction {
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!link || saving) return;
    setSaving(true);
    try {
      if (!(await saveFile({ link, ...signed }))) {
        errorToast({ line: RESOURCES_WORDS.cantDownload });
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

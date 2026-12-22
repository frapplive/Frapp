"use client";

import {
  RESOURCES_WORDS,
  selectDownloadUrl,
  selectForcedDownloadUrl,
  useDocumentDownloadUrl,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { toastLine } from "../root/toast-bridge";
import { copyText } from "../ui/copy";
import { toast } from "../ui/toast";

/**
 * What a file's menu does wherever the file is listed: Resources' own menu
 * and an event's attachments (#7974).
 */

/** Copies an address in Frapp, whole, and says so. */
export function copyPageLink(path: string): void {
  copyAddress(`${window.location.origin}${path}`);
}

/** Copies an address as it stands, and says so. */
export function copyAddress(url: string): void {
  copyText(
    url,
    RESOURCES_WORDS.linkCopied,
    "Copy file link",
    RESOURCES_WORDS.copyFailed,
  );
}

/** Saves a file by its id. */
export function useDownloadFile(): (id: string) => void {
  const fetchUrl = useDocumentDownloadUrl();
  return (id) => {
    fetchUrl.mutateAsync(id).then(
      (read) => {
        // The saved link; a server from before it has only the inline one,
        // which opens instead (`chapter-docs.md` § Two links).
        const url = selectForcedDownloadUrl(read) ?? selectDownloadUrl(read);
        if (!url) {
          toast({ line: RESOURCES_WORDS.cantDownload });
          return;
        }
        const link = document.createElement("a");
        link.href = url;
        link.rel = "noopener";
        link.click();
      },
      (error: unknown) =>
        toast({
          line: toastLine(RESOURCES_WORDS.cantDownload, errorCopy(error)),
        }),
    );
  };
}

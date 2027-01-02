import { filesOnTheirWay, isSentScope } from "@repo/chat-core/sending-files";
import { type DropAction, dropNotice } from "@repo/hooks/drop-notice";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { type FileOwn, releaseFile, stagedFiles } from "./staged-files";

/** The messages sent while their files were still going up (#9543). */
export const sendingFiles = filesOnTheirWay<FileOwn>(stagedFiles, {
  release: releaseFile,
});

// A message goes out in the chapter it was written in, so leaving that stops
// it. What waits in a message box is still there on the way back.
useChapterStore.subscribe((now, before) => {
  if (
    before.activeChapterId &&
    now.activeChapterId !== before.activeChapterId
  ) {
    sendingFiles.letAllGo();
  }
});

/** The files a message still waits for: a browser loses them with the page. */
const unsent = () =>
  stagedFiles
    .all(isSentScope)
    .filter(
      ({ status, retryable }) =>
        status === "uploading" || (status === "failed" && retryable),
    );

/** What leaving would drop of them, as a sentence; null when nothing. */
export const sendingDropNotice = (action: DropAction): string | null =>
  dropNotice(unsent().length, ["file you sent", "files you sent"], action);

// The browser asks before the tab closes or reloads over them.
const warn = (event: BeforeUnloadEvent) => event.preventDefault();
let warning = false;
stagedFiles.subscribe(() => {
  const wanted = unsent().length > 0;
  if (wanted === warning || typeof window === "undefined") return;
  warning = wanted;
  if (wanted) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
});

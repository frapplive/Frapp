import { browserNetworkState } from "@repo/chat-core/adapters";
import {
  type StagedUpload,
  stagedUploads,
} from "@repo/chat-core/staged-uploads";
import { useChapterStore } from "@/lib/stores/chapter-store";

/** What web keeps of a file itself, to draw it before the server has it. */
export type FileOwn = {
  filename: string;
  contentType: string;
  byteSize: number;
  /** The picked image, or a video's first frame; null for a file. */
  previewUrl: string | null;
  /** A video's length in whole seconds, once it is prepared. */
  seconds?: number | null;
};

/** A photo, video or file waiting in the message box (#8179), or sent ahead. */
export type StagedFile = StagedUpload & FileOwn;

/**
 * The files of this tab that are on their way up, in the store the phone's
 * photos wait in too (#8742): those in a message box, and those of a message
 * sent before they were up (`sending-files.ts`). With no connection they wait
 * for it. Taking one out stops its upload, and whatever that upload still
 * answers is forgotten.
 *
 * They belong to the member and the chapter they were picked in, and go with
 * either: the chapter's below, the member's as they sign out
 * (`lib/auth/session.ts`) or another takes over the tab (`frapp-root.tsx`).
 */
export const stagedFiles = stagedUploads<FileOwn>({
  net: browserNetworkState,
  release: releaseFile,
});

/** Lets go of the picture the browser holds for a file. */
export function releaseFile({ previewUrl }: FileOwn): void {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
}

/** Where a conversation's files wait, or a thread's, which are its own. */
export function boxOf(
  channelId: string | null,
  threadRootId: string | null = null,
): string | null {
  if (!channelId) return null;
  return threadRootId ? `${channelId}|${threadRootId}` : channelId;
}

useChapterStore.subscribe((now, before) => {
  if (
    before.activeChapterId &&
    now.activeChapterId !== before.activeChapterId
  ) {
    stagedFiles.dropAll();
  }
});

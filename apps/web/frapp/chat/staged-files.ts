"use client";

import { useCallback, useSyncExternalStore } from "react";
import * as Sentry from "@sentry/nextjs";
import { CHAT_FILE_LIMIT } from "@repo/chat-core/attachments";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import {
  chatPickLinks,
  useRequestChatUploadUrls,
  useUploadSignedUrl,
} from "@repo/hooks";
import {
  COMPOSER_WORDS,
  MAX_UPLOAD_LABEL,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  inspectUploadFile,
  isAllowedUploadExtension,
  isAllowedUploadMime,
} from "@repo/validation";
import {
  mintInPick,
  mintOne,
  uploadChatFile,
  uploadChatVideo,
  uploadFailureDescription,
} from "@/lib/chat/chat-upload";
import { canRetryUpload } from "@repo/hooks/error-copy";
import {
  boxOf,
  type FileOwn,
  type StagedFile,
  stagedFiles,
} from "@/lib/chat/staged-files";
import { recordUploadFailure } from "@repo/hooks/upload-record";
import {
  failedUploadsNotice,
  type FailedUploadsNotice,
} from "@repo/chat-core/failed-uploads-notice";
import { isSentScope } from "@repo/chat-core/sending-files";
import {
  type NewStagedUpload,
  sayFailedUploads,
  type StagedUploadResult,
} from "@repo/chat-core/staged-uploads";
import { dismissToast, errorToast } from "@repo/ui/web/toast";
import {
  prepareChatVideo,
  VideoRefusedError,
  type PreparedVideo,
} from "./video-prepare";

// What says that a message box's files didn't upload. Held outside React, as
// the files are, so one that fails after the member looked elsewhere is still
// said, and one they closed isn't said again when they come back. A message
// already sent says so itself (`not-sent-notice.ts`).
const notices = new Map<string, FailedUploadsNotice>();
stagedFiles.subscribe((scope) => {
  if (scope === null || isSentScope(scope)) return;
  sayFailedUploads(
    stagedFiles,
    stagedFiles.rowsIn(scope),
    (row) => ({ name: row.filename, photo: isPhoto(row) }),
    noticeOf(scope),
  );
});

function isPhoto({ contentType }: StagedFile): boolean {
  return contentType.startsWith("image/");
}

function noticeOf(scope: string): FailedUploadsNotice {
  let notice = notices.get(scope);
  if (!notice) {
    notice = failedUploadsNotice(
      {
        show: (line, retryAll) =>
          errorToast({
            line,
            track: "composer: files failed",
            retry: retryAll,
          }),
        dismiss: dismissToast,
      },
      stagedFiles.retry,
    );
    notices.set(scope, notice);
  }
  return notice;
}

/** Why a file was refused for good, or `null` when it can be tried again. */
function refusalOf(error: unknown): string | null {
  if (error instanceof VideoRefusedError) {
    return error.refusal === "unplayable"
      ? COMPOSER_WORDS.videoUnplayable
      : COMPOSER_WORDS.videoUnprepared;
  }
  return canRetryUpload(error) ? null : uploadFailureDescription(error);
}

/** One run of a file's upload, as the store reads it: how it ended, recorded. */
async function ended(
  upload: Promise<OutboxAttachment>,
  signal: AbortSignal,
): Promise<StagedUploadResult> {
  try {
    return { status: "attached", attachment: await upload };
  } catch (error) {
    // Removed: nothing it answers is drawn, and it didn't fail.
    if (signal.aborted) return { status: "cancelled" };
    recordUploadFailure(error);
    if (error instanceof VideoRefusedError) {
      Sentry.captureMessage("chat video refused", {
        level: "info",
        tags: { reason: error.refusal },
      });
    }
    const why = refusalOf(error);
    return {
      status: "refused",
      reason: why ?? uploadFailureDescription(error),
      retryable: why === null,
    };
  }
}

/** Test seam: nothing waiting anywhere. */
export function resetStagedFilesForTests(): void {
  notices.clear();
  stagedFiles.dropAll();
}

/**
 * The files waiting for the next send in one conversation or thread. A pick,
 * a paste and a drop share the same staging queue, per-message limit
 * (`CHAT_FILE_LIMIT`), and refusal toasts: photos and documents check
 * `inspectUploadFile("document")`, while a video takes its own path with the
 * `video` kind and its own size limit. Removing one drops it from the message;
 * one still uploading is forgotten when it lands.
 *
 * Passing `threadRootId` isolates staged thread files from the parent channel
 * and passes `for_thread: true` when minting signed upload URLs so read-only
 * channels that allow thread replies can attach files.
 */
export function useStagedFiles(
  channelId: string | null,
  threadRootId: string | null = null,
) {
  const scope = boxOf(channelId, threadRootId);
  const forThread = Boolean(threadRootId);
  const requestUploadUrls = useRequestChatUploadUrls();
  const uploadSignedUrl = useUploadSignedUrl();
  const files = useSyncExternalStore(
    stagedFiles.subscribe,
    () => stagedFiles.rowsIn(scope),
    () => stagedFiles.rowsIn(null),
  );
  const mintAll = requestUploadUrls.mutateAsync;
  const put = uploadSignedUrl.mutateAsync;

  const add = useCallback(
    (picked: readonly File[]) => {
      if (!channelId || !scope || picked.length === 0) return;
      const room = Math.max(
        0,
        CHAT_FILE_LIMIT - stagedFiles.rowsIn(scope).length,
      );
      let refusedSize = false;
      let refusedVideoSize = false;
      let refusedType = false;
      let allowed = 0;
      const taken: NewStagedUpload<FileOwn>[] = [];
      // The photos and files of this pick ask for their links together, in
      // one request once the pick is read (#8530); a video asks on its own.
      let asking = 0;
      let links: ReturnType<typeof chatPickLinks> | null = null;
      for (const file of picked) {
        const isVideo =
          isAllowedUploadMime("video", file.type) ||
          isAllowedUploadExtension("video", file.name);
        if (isVideo) {
          const inspected = inspectUploadFile(
            "video",
            file,
            MAX_VIDEO_UPLOAD_BYTES,
          );
          if (!inspected.ok) {
            if (inspected.reason === "size") refusedVideoSize = true;
            else refusedType = true;
            continue;
          }
          allowed += 1;
          if (taken.length >= room) continue;
          const { contentType } = inspected;
          // Made once: a Try again sends the same prepared copy.
          let prepared: PreparedVideo | null = null;
          const upload = async (
            onProgress: (sent: number) => void,
            signal: AbortSignal,
            draw: (now: Partial<FileOwn>) => void,
          ) => {
            if (!prepared) {
              const made = await prepareChatVideo(file, contentType);
              signal.throwIfAborted();
              prepared = made;
              draw({
                previewUrl: made.poster ? objectUrl(made.poster) : null,
                seconds: made.seconds,
                width: made.width,
                height: made.height,
              });
            }
            return uploadChatVideo({
              file,
              prepared,
              contentType,
              channelId,
              mint: mintOne(mintAll),
              put,
              supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
              forThread,
              signal,
              onProgress: (sent, total) =>
                onProgress(total > 0 ? sent / total : 0),
            });
          };
          taken.push({
            filename: file.name,
            contentType,
            byteSize: file.size,
            previewUrl: null,
            seconds: null,
            upload: (onProgress, signal, draw) =>
              ended(upload(onProgress, signal, draw), signal),
          });
          continue;
        }
        const inspected = inspectUploadFile("document", file);
        if (!inspected.ok) {
          if (inspected.reason === "size") refusedSize = true;
          else refusedType = true;
          continue;
        }
        allowed += 1;
        if (taken.length >= room) continue;
        const { contentType } = inspected;
        const index = asking++;
        // The pick's request is the first run's; a Try again asks alone.
        let first = true;
        taken.push({
          filename: file.name,
          contentType,
          byteSize: file.size,
          previewUrl: contentType.startsWith("image/") ? objectUrl(file) : null,
          upload: (onProgress, signal) => {
            const pick = first ? links : null;
            first = false;
            // A file that settles without asking (it failed first) lets the
            // rest go without it.
            return ended(
              uploadChatFile({
                file,
                contentType,
                channelId,
                mint: pick ? mintInPick(pick, index) : mintOne(mintAll),
                put,
                forThread,
                signal,
                onProgress,
              }),
              signal,
            ).finally(() => pick?.drop(index));
          },
        });
      }
      if (asking > 0) {
        links = chatPickLinks(asking, channelId, forThread, mintAll);
      }
      const keys = stagedFiles.stage(scope, taken);
      taken.forEach(({ previewUrl }, index) => {
        if (previewUrl) void measure(keys[index]!, previewUrl);
      });
      // Everything left out is said, in one line: a refusal, and the files
      // past the limit, which a refusal in the same pick would otherwise hide.
      const said = [
        refusedSize ? COMPOSER_WORDS.tooLarge(MAX_UPLOAD_LABEL) : null,
        refusedVideoSize
          ? COMPOSER_WORDS.videoTooLarge(MAX_VIDEO_UPLOAD_LABEL)
          : null,
        refusedType ? COMPOSER_WORDS.wrongType : null,
        allowed > room ? COMPOSER_WORDS.tooMany(CHAT_FILE_LIMIT) : null,
      ].filter((line): line is string => line !== null);
      if (said.length > 0)
        errorToast({ line: said.join(". "), track: "staged-files: join" });
    },
    [channelId, scope, forThread, mintAll, put],
  );

  /** Empties the row once a send has taken what was waiting. */
  const clear = useCallback(
    () => stagedFiles.drop(stagedFiles.take(scope)),
    [scope],
  );

  /**
   * Takes everything waiting off the row, previews kept, for a Send later
   * that clears the box as it goes (#4956): `putBack` returns them if it
   * fails, `drop` lets them go once they went or can't come back.
   */
  const take = useCallback(() => stagedFiles.take(scope), [scope]);

  /**
   * Puts taken files back, into a row nothing new was staged in since;
   * otherwise they go, as today's composer's do. Answers whether they came
   * back.
   */
  const putBack = useCallback(
    (taken: readonly StagedFile[]): boolean => {
      if (taken.length === 0) return true;
      if (!scope || stagedFiles.rowsIn(scope).length > 0) {
        stagedFiles.drop(taken);
        return false;
      }
      stagedFiles.putBack(scope, taken);
      return true;
    },
    [scope],
  );

  return {
    files,
    uploading: files.some(({ status }) => status === "uploading"),
    /** The files that didn't upload and wait to be tried again. */
    failed: files
      .filter(({ status }) => status === "failed")
      .map((row) => ({ key: row.key, photo: isPhoto(row) })),
    /** What a send carries now: every file the bucket already has. */
    ready: files.flatMap((row) => (row.attachment ? [row.attachment] : [])),
    add,
    remove,
    retry: stagedFiles.retry,
    clear,
    take,
    putBack,
    drop: stagedFiles.drop,
    /** How many wait right now, read at the call rather than the render. */
    waitingNow: () => stagedFiles.rowsIn(scope).length,
  };
}

/** Takes one file out of the message, letting its preview go. */
const remove = (key: string): void => stagedFiles.remove([key]);

/** Keeps what a picture measures, so a lone one is drawn at its own shape. */
async function measure(key: string, src: string): Promise<void> {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch {
    // The browser can't draw it: it stays a square.
    return;
  }
  const { naturalWidth: width, naturalHeight: height } = image;
  stagedFiles.draw(key, { width, height });
}

function objectUrl(file: Blob): string | null {
  if (typeof URL.createObjectURL !== "function") return null;
  try {
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

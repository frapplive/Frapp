"use client";

import { useCallback, useSyncExternalStore } from "react";
import * as Sentry from "@sentry/nextjs";
import {
  CHAT_FILE_LIMIT,
  nextUploadProgress,
} from "@repo/chat-core/attachments";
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
  type MintChatUpload,
} from "@/lib/chat/chat-upload";
import { canRetryUpload } from "@repo/hooks/error-copy";
import { recordUploadFailure } from "@repo/hooks/upload-record";
import {
  failedUploadsNotice,
  type FailedUpload,
  type FailedUploadsNotice,
} from "@repo/chat-core/failed-uploads-notice";
import { dismissToast, errorToast } from "../ui/toast";
import {
  prepareChatVideo,
  VideoRefusedError,
  type PreparedVideo,
} from "./video-prepare";

/**
 * A photo, video or file waiting in the composer's box (#8179). It goes up as
 * soon as it is picked, pasted or dropped, so Send only waits for what is still
 * on its way: `attachment` is set once the bucket has it.
 */
export type StagedFile = {
  key: string;
  filename: string;
  contentType: string;
  /** The picked image or video's first frame, drawn while it waits; null for a file. */
  previewUrl: string | null;
  /** Video length in whole seconds, drawn as a chip once prepared. */
  seconds?: number | null;
  /** How much has gone up, from 0 to 1: the ring over it. */
  progress: number;
  attachment: OutboxAttachment | null;
  /**
   * It didn't go up, and trying again can work: it waits with its retry
   * mark, and an error toast says so once (#8544).
   */
  failed?: boolean;
};

/*
 * What waits, per conversation, for this tab. Held outside React because a
 * conversation's pane remounts each time the member opens it (it is keyed
 * by the channel): photos staged in one conversation are still there after
 * a look at another, beside the draft that is kept the same way, and an
 * upload still on its way lands where it was started.
 */
const NONE: StagedFile[] = [];
const waiting = new Map<string, StagedFile[]>();
const listeners = new Set<() => void>();
// Per-file AbortController: removing a staged file stops its upload, and
// whatever that upload still answers is forgotten.
const controllers = new Map<string, AbortController>();
// How each failed file goes up again (#8544).
const retries = new Map<string, () => void>();
// What says that a conversation's files didn't upload. Held here with the
// files, so one that fails after the member looked elsewhere is still said,
// and one they closed isn't said again when they come back.
const notices = new Map<string, FailedUploadsNotice>();

function rowsOf(channelId: string | null): StagedFile[] {
  return (channelId && waiting.get(channelId)) || NONE;
}

function change(
  channelId: string,
  next: (rows: StagedFile[]) => StagedFile[],
): void {
  const rows = next(rowsOf(channelId));
  if (rows.length === 0) waiting.delete(channelId);
  else waiting.set(channelId, rows);
  for (const listener of listeners) listener();
  const failed = failedOf(rows);
  if (failed.length > 0 || notices.has(channelId)) {
    noticeOf(channelId).update(failed);
  }
}

function isPhoto(contentType: string): boolean {
  return contentType.startsWith("image/");
}

/** The files that didn't upload and wait to be tried again. */
function failedOf(rows: readonly StagedFile[]): FailedUpload[] {
  return rows.flatMap((row) =>
    row.failed ? [{ key: row.key, photo: isPhoto(row.contentType) }] : [],
  );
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
      (key) => tryAgain(scope, key),
    );
    notices.set(scope, notice);
  }
  return notice;
}

/** Tries a file that didn't upload again (#8544). */
function tryAgain(scope: string, key: string): void {
  const again = retries.get(key);
  if (!again) return;
  retries.delete(key);
  change(scope, (rows) =>
    rows.map((row) =>
      row.key === key ? { ...row, failed: false, progress: 0 } : row,
    ),
  );
  again();
}

/** Takes one file off its row, letting its preview go. */
function dropRow(scope: string, key: string): void {
  change(scope, (rows) => {
    release(rows.find((row) => row.key === key)?.previewUrl ?? null);
    return rows.filter((row) => row.key !== key);
  });
}

function patchRow(
  scope: string,
  key: string,
  patch: Partial<StagedFile>,
): void {
  change(scope, (rows) =>
    rows.map((row) => (row.key === key ? { ...row, ...patch } : row)),
  );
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

/**
 * One run of a staged file's upload: its first, or a Try again. Draws how far
 * it has got, then its claim. One that failed waits with its retry mark,
 * where `again` can work; one that was refused leaves the box with why
 * (#8544). Removing the file ends the run, and nothing it answers is drawn.
 */
async function runUpload(
  scope: string,
  file: Pick<StagedFile, "key" | "filename" | "contentType">,
  upload: (
    signal: AbortSignal,
    onProgress: (sent: number) => void,
  ) => Promise<OutboxAttachment>,
  again: () => void,
): Promise<void> {
  const { key } = file;
  const controller = new AbortController();
  const { signal } = controller;
  controllers.set(key, controller);
  let shown = 0;
  try {
    const attachment = await upload(signal, (sent) => {
      if (signal.aborted) return;
      const now = nextUploadProgress(shown, sent);
      if (now === null) return;
      shown = now;
      patchRow(scope, key, { progress: now });
    });
    if (signal.aborted) return;
    controllers.delete(key);
    patchRow(scope, key, { progress: 1, attachment });
  } catch (error) {
    if (signal.aborted) return;
    recordUploadFailure(error);
    controllers.delete(key);
    const why = refusalOf(error);
    if (why === null) {
      retries.set(key, again);
      patchRow(scope, key, { progress: 0, failed: true });
      return;
    }
    if (error instanceof VideoRefusedError) {
      Sentry.captureMessage("chat video refused", {
        level: "info",
        tags: { reason: error.refusal },
      });
    }
    dropRow(scope, key);
    noticeOf(scope).refused({
      name: file.filename,
      photo: isPhoto(file.contentType),
      why,
    });
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function release(url: string | null): void {
  if (url) URL.revokeObjectURL(url);
}

/** Test seam: nothing waiting anywhere. */
export function resetStagedFilesForTests(): void {
  waiting.clear();
  notices.clear();
  for (const controller of controllers.values()) controller.abort();
  controllers.clear();
  retries.clear();
}

function scopeKey(
  channelId: string | null,
  threadRootId: string | null,
): string | null {
  if (!channelId) return null;
  return threadRootId ? `${channelId}|${threadRootId}` : channelId;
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
  const scope = scopeKey(channelId, threadRootId);
  const forThread = Boolean(threadRootId);
  const requestUploadUrls = useRequestChatUploadUrls();
  const uploadSignedUrl = useUploadSignedUrl();
  const files = useSyncExternalStore(
    subscribe,
    () => rowsOf(scope),
    () => NONE,
  );
  const mintAll = requestUploadUrls.mutateAsync;
  const put = uploadSignedUrl.mutateAsync;

  const add = useCallback(
    (picked: readonly File[]) => {
      if (!channelId || !scope || picked.length === 0) return;
      const room = Math.max(0, CHAT_FILE_LIMIT - rowsOf(scope).length);
      let refusedSize = false;
      let refusedVideoSize = false;
      let refusedType = false;
      let allowed = 0;
      const taken: StagedFile[] = [];
      // The photos and files of this pick ask for their links together, in
      // one request once the pick is read (#8530); a video asks on its own.
      const pickUploads: Array<(mint: MintChatUpload) => Promise<void>> = [];
      const videoUploads: Array<() => Promise<void>> = [];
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
          const key = `${file.name}:${file.size}:${Math.random().toString(36).slice(2)}`;
          const { contentType } = inspected;
          taken.push({
            key,
            filename: file.name,
            contentType,
            previewUrl: null,
            seconds: null,
            progress: 0,
            attachment: null,
          });
          // Made once: a Try again sends the same prepared copy.
          let prepared: PreparedVideo | null = null;
          const go = (): Promise<void> =>
            runUpload(
              scope,
              { key, filename: file.name, contentType },
              async (signal, onProgress) => {
                if (!prepared) {
                  const made = await prepareChatVideo(file, contentType);
                  signal.throwIfAborted();
                  prepared = made;
                  patchRow(scope, key, {
                    previewUrl: made.poster ? objectUrl(made.poster) : null,
                    seconds: made.seconds,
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
              },
              () => void go(),
            );
          videoUploads.push(go);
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
        const key = `${file.name}:${file.size}:${Math.random().toString(36).slice(2)}`;
        taken.push({
          key,
          filename: file.name,
          contentType: inspected.contentType,
          previewUrl: inspected.contentType.startsWith("image/")
            ? objectUrl(file)
            : null,
          progress: 0,
          attachment: null,
        });
        const go = (mint: MintChatUpload): Promise<void> =>
          runUpload(
            scope,
            {
              key,
              filename: file.name,
              contentType: inspected.contentType,
            },
            (signal, onProgress) =>
              uploadChatFile({
                file,
                contentType: inspected.contentType,
                channelId,
                mint,
                put,
                forThread,
                signal,
                onProgress,
              }),
            () => void go(mintOne(mintAll)),
          );
        pickUploads.push(go);
      }
      if (taken.length > 0) change(scope, (rows) => [...rows, ...taken]);
      for (const start of videoUploads) void start();
      if (pickUploads.length > 0) {
        const pick = chatPickLinks(
          pickUploads.length,
          channelId,
          forThread,
          mintAll,
        );
        // A file that settles without asking (it failed first) lets the
        // rest go without it.
        pickUploads.forEach((start, index) => {
          void start(mintInPick(pick, index)).finally(() => pick.drop(index));
        });
      }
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

  const remove = useCallback(
    (key: string) => {
      if (!scope) return;
      controllers.get(key)?.abort();
      controllers.delete(key);
      retries.delete(key);
      dropRow(scope, key);
    },
    [scope],
  );

  const retry = useCallback(
    (key: string) => {
      if (scope) tryAgain(scope, key);
    },
    [scope],
  );

  /** Empties the row once a send has taken what was waiting. */
  const clear = useCallback(() => {
    if (!scope) return;
    change(scope, (rows) => {
      for (const row of rows) {
        release(row.previewUrl);
        retries.delete(row.key);
      }
      return NONE;
    });
  }, [scope]);

  /**
   * Takes everything waiting off the row, previews kept, for a Send later
   * that clears the box as it goes (#4956): `putBack` returns them if it
   * fails, `drop` lets them go once they went or can't come back.
   */
  const take = useCallback((): StagedFile[] => {
    if (!scope) return NONE;
    const taken = rowsOf(scope);
    if (taken.length > 0) change(scope, () => NONE);
    return taken;
  }, [scope]);

  /**
   * Puts taken files back, into a row nothing new was staged in since;
   * otherwise they go, as today's composer's do. Answers whether they came
   * back.
   */
  const putBack = useCallback(
    (taken: readonly StagedFile[]): boolean => {
      if (taken.length === 0) return true;
      if (!scope || rowsOf(scope).length > 0) {
        for (const row of taken) release(row.previewUrl);
        return false;
      }
      change(scope, () => [...taken]);
      return true;
    },
    [scope],
  );

  /** Lets taken files go: their previews are released. */
  const drop = useCallback((taken: readonly StagedFile[]) => {
    for (const row of taken) release(row.previewUrl);
  }, []);

  return {
    files,
    uploading: files.some((row) => !row.attachment && !row.failed),
    /** The files that didn't upload and wait to be tried again. */
    failed: failedOf(files),
    /** What a send carries now: every file the bucket already has. */
    ready: files.flatMap((row) => (row.attachment ? [row.attachment] : [])),
    add,
    remove,
    retry,
    clear,
    take,
    putBack,
    drop,
    /** How many wait right now, read at the call rather than the render. */
    waitingNow: () => rowsOf(scope).length,
  };
}

export type StagedFiles = ReturnType<typeof useStagedFiles>;

function objectUrl(file: Blob): string | null {
  if (typeof URL.createObjectURL !== "function") return null;
  try {
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

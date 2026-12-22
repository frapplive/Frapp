"use client";

import { useCallback, useSyncExternalStore } from "react";
import * as Sentry from "@sentry/nextjs";
import {
  CHAT_FILE_LIMIT,
  nextUploadProgress,
} from "@repo/chat-core/attachments";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { useRequestChatUploadUrl, useUploadSignedUrl } from "@repo/hooks";
import {
  COMPOSER_WORDS,
  MAX_UPLOAD_LABEL,
  MAX_VIDEO_UPLOAD_BYTES,
  MAX_VIDEO_UPLOAD_LABEL,
  inspectUploadFile,
  isAllowedUploadExtension,
  isAllowedUploadMime,
} from "@repo/validation";
import { failureReason, type FailureReason } from "@repo/hooks/action-failure";
import { createUploadsVoice } from "@repo/hooks/composer-failures";
import { uploadChatFile, uploadChatVideo } from "@/lib/chat/chat-upload";
import { toast, toastStore } from "../ui/toast";
import { prepareChatVideo, VideoRefusedError } from "./video-prepare";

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
   * Set once it didn't upload: why, and whether trying it again can work.
   * It stays in the box with a retry mark (#8544), as the phone's does.
   */
  failed?: FailureReason | null;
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
// Removed before its upload landed: the upload is forgotten when it does.
const removed = new Set<string>();
// Per-video AbortController so removing a staged video stops its upload.
const controllers = new Map<string, AbortController>();
// Each waiting file's upload, kept to try again.
const uploads = new Map<string, () => void>();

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
  voiceOf(channelId).sync({
    failed: rows.flatMap((row) => (row.failed ? [row.failed] : [])),
    uploading: rows.some(goingUp),
    noun: failedNoun(rows),
    retry: () => {
      for (const row of rowsOf(channelId)) {
        if (row.failed?.retry) tryAgain(channelId, row.key);
      }
    },
  });
}

const goingUp = (row: StagedFile) => !row.attachment && !row.failed;

/** What those that didn't upload are called: photos, or files once one isn't. */
const failedNoun = (rows: readonly StagedFile[]): "photo" | "file" =>
  rows.every((row) => !row.failed || row.contentType.startsWith("image/"))
    ? "photo"
    : "file";

/*
 * Each conversation's say about its failed uploads (#8544), outside React as
 * its files are: one that fails after the member moved on is still said, and
 * coming back doesn't say it twice.
 */
const voices = new Map<string, ReturnType<typeof createUploadsVoice>>();

function voiceOf(scope: string) {
  let voice = voices.get(scope);
  if (!voice) voices.set(scope, (voice = createUploadsVoice(toastStore)));
  return voice;
}

/** Tries a file that didn't upload again. */
function tryAgain(scope: string, key: string): void {
  const upload = uploads.get(key);
  const row = rowsOf(scope).find((entry) => entry.key === key);
  if (!upload || !row?.failed) return;
  patch(scope, key, { failed: null, progress: 0 });
  upload();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function release(url: string | null): void {
  if (url) URL.revokeObjectURL(url);
}

/** Lets a row go: its preview, and the file kept to try it again. */
function letGo(row: StagedFile): void {
  release(row.previewUrl);
  uploads.delete(row.key);
}

/** One row's change, where it still waits. */
function patch(scope: string, key: string, to: Partial<StagedFile>): void {
  change(scope, (rows) =>
    rows.map((row) => (row.key === key ? { ...row, ...to } : row)),
  );
}

/** Test seam: nothing waiting anywhere. */
export function resetStagedFilesForTests(): void {
  waiting.clear();
  removed.clear();
  for (const controller of controllers.values()) controller.abort();
  controllers.clear();
  uploads.clear();
  for (const voice of voices.values()) voice.stop();
  voices.clear();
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
 * one still uploading is forgotten when it lands. One that didn't upload stays
 * to be tried again (`retry`), and an error toast says so (#8544).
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
  const requestUploadUrl = useRequestChatUploadUrl();
  const uploadSignedUrl = useUploadSignedUrl();
  const files = useSyncExternalStore(
    subscribe,
    () => rowsOf(scope),
    () => NONE,
  );
  const mint = requestUploadUrl.mutateAsync;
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
          taken.push({
            key,
            filename: file.name,
            contentType: inspected.contentType,
            previewUrl: null,
            seconds: null,
            progress: 0,
            attachment: null,
          });
          const upload = async () => {
            const controller = new AbortController();
            controllers.set(key, controller);
            let shown = 0;
            try {
              const prepared = await prepareChatVideo(
                file,
                inspected.contentType,
              );
              if (controller.signal.aborted || removed.has(key)) {
                removed.delete(key);
                controllers.delete(key);
                return;
              }
              const posterUrl = prepared.poster
                ? objectUrl(prepared.poster)
                : null;
              let kept = false;
              change(scope, (rows) =>
                rows.map((row) => {
                  if (row.key !== key) return row;
                  kept = true;
                  // Another try draws its own first frame.
                  release(row.previewUrl);
                  return {
                    ...row,
                    previewUrl: posterUrl,
                    seconds: prepared.seconds,
                  };
                }),
              );
              if (!kept) {
                release(posterUrl);
                controllers.delete(key);
                return;
              }
              const attachment = await uploadChatVideo({
                file,
                prepared,
                contentType: inspected.contentType,
                channelId,
                mint,
                put,
                supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
                forThread,
                signal: controller.signal,
                onProgress: (sent, total) => {
                  if (removed.has(key) || controller.signal.aborted) return;
                  const fraction = total > 0 ? sent / total : 0;
                  const now = nextUploadProgress(shown, fraction);
                  if (now === null) return;
                  shown = now;
                  change(scope, (rows) =>
                    rows.map((row) =>
                      row.key === key && !row.attachment
                        ? { ...row, progress: now }
                        : row,
                    ),
                  );
                },
              });
              controllers.delete(key);
              if (removed.delete(key) || controller.signal.aborted) return;
              change(scope, (rows) =>
                rows.map((row) =>
                  row.key === key ? { ...row, progress: 1, attachment } : row,
                ),
              );
            } catch (error: unknown) {
              controllers.delete(key);
              if (removed.delete(key) || controller.signal.aborted) return;
              if (error instanceof VideoRefusedError) {
                // Refused for what it is, so it leaves the box.
                change(scope, (rows) => {
                  for (const row of rows) if (row.key === key) letGo(row);
                  return rows.filter((row) => row.key !== key);
                });
                Sentry.captureMessage("chat video refused", {
                  level: "info",
                  tags: { reason: error.refusal },
                });
                const line =
                  error.refusal === "unplayable"
                    ? COMPOSER_WORDS.videoUnplayable
                    : COMPOSER_WORDS.videoUnprepared;
                toast({ line, track: "staged-files: video refused" });
                return;
              }
              patch(scope, key, { failed: failureReason(error) });
            }
          };
          uploads.set(key, () => void upload());
          void upload();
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
        const upload = () => {
          let shown = 0;
          void uploadChatFile({
            file,
            contentType: inspected.contentType,
            channelId,
            mint,
            put,
            forThread,
            onProgress: (sent) => {
              if (removed.has(key)) return;
              const now = nextUploadProgress(shown, sent);
              if (now === null) return;
              shown = now;
              change(scope, (rows) =>
                rows.map((row) =>
                  row.key === key && !row.attachment
                    ? { ...row, progress: now }
                    : row,
                ),
              );
            },
          }).then(
            (attachment) => {
              if (removed.delete(key)) return;
              patch(scope, key, { progress: 1, attachment });
            },
            (error: unknown) => {
              if (removed.delete(key)) return;
              patch(scope, key, { failed: failureReason(error) });
            },
          );
        };
        uploads.set(key, upload);
        upload();
      }
      if (taken.length > 0) change(scope, (rows) => [...rows, ...taken]);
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
        toast({ line: said.join(". "), track: "staged-files: join" });
    },
    [channelId, scope, forThread, mint, put],
  );

  const remove = useCallback(
    (key: string) => {
      if (!scope) return;
      const controller = controllers.get(key);
      if (controller) {
        controllers.delete(key);
        controller.abort();
      }
      change(scope, (rows) => {
        const row = rows.find((entry) => entry.key === key);
        // One still going up is forgotten when it lands.
        if (row && !row.attachment && !row.failed) removed.add(key);
        if (row) letGo(row);
        return rows.filter((entry) => entry.key !== key);
      });
    },
    [scope],
  );

  /** Tries a file that didn't upload again. */
  const retry = useCallback(
    (key: string) => {
      if (scope) tryAgain(scope, key);
    },
    [scope],
  );

  /** Says the ones that didn't upload again: a press on the Send they hold. */
  const sayFailed = useCallback(() => {
    if (scope) voiceOf(scope).again();
  }, [scope]);

  /** Empties the row once a send has taken what was waiting. */
  const clear = useCallback(() => {
    if (!scope) return;
    change(scope, (rows) => {
      for (const row of rows) letGo(row);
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
        for (const row of taken) letGo(row);
        return false;
      }
      change(scope, () => [...taken]);
      return true;
    },
    [scope],
  );

  /** Lets taken files go: their previews are released. */
  const drop = useCallback((taken: readonly StagedFile[]) => {
    for (const row of taken) letGo(row);
  }, []);

  return {
    files,
    uploading: files.some(goingUp),
    /** Those that didn't upload, each still in the box to try again. */
    failed: files.filter((row) => row.failed).length,
    failedNoun: failedNoun(files),
    /** What a send carries now: every file the bucket already has. */
    ready: files.flatMap((row) => (row.attachment ? [row.attachment] : [])),
    add,
    remove,
    retry,
    sayFailed,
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

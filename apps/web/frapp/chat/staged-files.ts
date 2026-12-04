"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CHAT_FILE_LIMIT } from "@repo/chat-core/attachments";
import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { definitiveRefusalMessage } from "@repo/chat-core/chat-client";
import { useRequestChatUploadUrl, useUploadSignedUrl } from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  COMPOSER_WORDS,
  MAX_UPLOAD_LABEL,
  inspectUploadFile,
  readPreviewUpload,
  readSignedUpload,
} from "@repo/validation";
import { describeChatPhoto } from "@/lib/chat/photo-preview";
import { putPhotoWithPreview } from "@/lib/photo-upload";
import { toast } from "../ui/toast";

/**
 * A photo or file waiting above the composer's field (R6Composer, "Photos
 * waiting to send"). It goes up as soon as it is picked, pasted or dropped,
 * as today's chat does, so Send only waits for what is still on its way:
 * `attachment` is set once the bucket has it.
 */
export type StagedFile = {
  key: string;
  filename: string;
  contentType: string;
  /** The picked image itself, drawn while it waits; null for a file. */
  previewUrl: string | null;
  attachment: OutboxAttachment | null;
};

/**
 * The files waiting for the next send in one conversation. A pick, a paste
 * and a drop share one path: the same type and size checks as today's
 * composer (`inspectUploadFile("document")`), the same limit per message
 * (`CHAT_FILE_LIMIT`), and a toast for what was left out. Removing one drops
 * it from the message; one still uploading is forgotten when it lands.
 */
export function useStagedFiles(channelId: string | null) {
  const requestUploadUrl = useRequestChatUploadUrl();
  const uploadSignedUrl = useUploadSignedUrl();
  // Kept with the conversation they were staged in: another conversation
  // starts with nothing waiting, and an upload still on its way for the last
  // one lands nowhere.
  const [held, setHeld] = useState<{
    channelId: string | null;
    files: StagedFile[];
  }>({ channelId, files: [] });
  const files = held.channelId === channelId ? held.files : NONE;
  // What every change starts from, read between renders: a second paste
  // before the first one's render still counts the first toward the limit.
  const latest = useRef(held);
  const commit = useCallback(
    (channel: string | null, next: (rows: StagedFile[]) => StagedFile[]) => {
      const base =
        latest.current.channelId === channel ? latest.current.files : NONE;
      latest.current = { channelId: channel, files: next(base) };
      setHeld(latest.current);
    },
    [],
  );
  const removed = useRef(new Set<string>());
  const urls = useRef(new Set<string>());

  const release = useCallback((url: string | null) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    urls.current.delete(url);
  }, []);

  useEffect(() => {
    const owned = urls.current;
    return () => {
      for (const url of owned) URL.revokeObjectURL(url);
      owned.clear();
    };
  }, []);

  const upload = useCallback(
    async (key: string, file: File, contentType: string, channel: string) => {
      try {
        // Size, blur and a smaller copy for readers; never throws.
        const described = await describeChatPhoto(file, contentType);
        const signed = await requestUploadUrl.mutateAsync({
          id: channel,
          body: {
            filename: file.name,
            content_type: contentType,
            ...(described.preview ? { with_preview: true } : {}),
          },
        });
        const { signedUrl, storagePath } = readSignedUpload(signed);
        const previewStoragePath = await putPhotoWithPreview({
          put: uploadSignedUrl.mutateAsync,
          signedUrl,
          file,
          contentType,
          previewTicket: described.preview ? readPreviewUpload(signed) : null,
          preview: described.preview,
        });
        if (removed.current.has(key)) return;
        if (latest.current.channelId !== channel) return;
        const attachment: OutboxAttachment = {
          storagePath,
          filename: file.name,
          contentType,
          byteSize: file.size,
          width: described.width,
          height: described.height,
          thumbhash: described.thumbhash,
          ...(previewStoragePath ? { previewStoragePath } : {}),
        };
        commit(channel, (rows) =>
          rows.map((row) => (row.key === key ? { ...row, attachment } : row)),
        );
      } catch (error) {
        if (removed.current.has(key)) return;
        if (latest.current.channelId !== channel) return;
        commit(channel, (rows) => {
          release(rows.find((row) => row.key === key)?.previewUrl ?? null);
          return rows.filter((row) => row.key !== key);
        });
        toast({
          line: `${COMPOSER_WORDS.uploadFailed(file.name)}. ${failureReason(error)}`,
        });
      } finally {
        removed.current.delete(key);
      }
    },
    [commit, release, requestUploadUrl, uploadSignedUrl],
  );

  const add = useCallback(
    (picked: readonly File[]) => {
      if (!channelId || picked.length === 0) return;
      const waiting =
        latest.current.channelId === channelId ? latest.current.files : NONE;
      const room = Math.max(0, CHAT_FILE_LIMIT - waiting.length);
      let refused: "size" | "type" | null = null;
      const taken: StagedFile[] = [];
      for (const file of picked) {
        const inspected = inspectUploadFile("document", file);
        if (!inspected.ok) {
          refused ??= inspected.reason === "size" ? "size" : "type";
          continue;
        }
        if (taken.length >= room) continue;
        const key = `${file.name}:${file.size}:${Math.random().toString(36).slice(2)}`;
        const previewUrl = inspected.contentType.startsWith("image/")
          ? objectUrl(file)
          : null;
        if (previewUrl) urls.current.add(previewUrl);
        taken.push({
          key,
          filename: file.name,
          contentType: inspected.contentType,
          previewUrl,
          attachment: null,
        });
        void upload(key, file, inspected.contentType, channelId);
      }
      if (taken.length > 0) commit(channelId, (rows) => [...rows, ...taken]);
      if (refused === "size") {
        toast({ line: COMPOSER_WORDS.tooLarge(MAX_UPLOAD_LABEL) });
      } else if (refused === "type") {
        toast({ line: COMPOSER_WORDS.wrongType });
      } else if (picked.length > room) {
        toast({ line: COMPOSER_WORDS.tooMany(CHAT_FILE_LIMIT) });
      }
    },
    [channelId, commit, upload],
  );

  const remove = useCallback(
    (key: string) => {
      removed.current.add(key);
      commit(channelId, (rows) => {
        const row = rows.find((entry) => entry.key === key);
        // One already up is no longer waited on, so its forgetting is now.
        if (row?.attachment) removed.current.delete(key);
        release(row?.previewUrl ?? null);
        return rows.filter((entry) => entry.key !== key);
      });
    },
    [channelId, commit, release],
  );

  /** Empties the row once a send has taken what was waiting. */
  const clear = useCallback(
    () =>
      commit(channelId, (rows) => {
        for (const row of rows) release(row.previewUrl);
        return NONE;
      }),
    [channelId, commit, release],
  );

  return {
    files,
    uploading: files.some((row) => !row.attachment),
    canAdd: Boolean(channelId),
    /** What a send carries now: every file the bucket already has. */
    ready: files.flatMap((row) => (row.attachment ? [row.attachment] : [])),
    add,
    remove,
    clear,
  };
}

export type StagedFiles = ReturnType<typeof useStagedFiles>;

const NONE: StagedFile[] = [];

function objectUrl(file: File): string | null {
  if (typeof URL.createObjectURL !== "function") return null;
  try {
    return URL.createObjectURL(file);
  } catch {
    return null;
  }
}

/**
 * Why an upload failed, as today's composer says it: the server's own
 * reason when it refused for good (lost the right to post, a file it
 * won't take), else what a retry might fix.
 */
function failureReason(error: unknown): string {
  if (error instanceof Error) return errorCopy(error, "Try again in a moment.");
  return definitiveRefusalMessage(error) ?? "Try again in a moment.";
}

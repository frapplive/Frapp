"use client";

import { localIsoDate } from "@repo/formatting";
import {
  useConfirmDocumentUpload,
  useRequestDocumentUploadUrl,
} from "@repo/hooks";
import {
  inspectDocumentFile,
  putDocumentFile,
  titleFromFilename,
} from "@repo/hooks/document-file-upload";
import { errorCopy } from "@repo/hooks/error-copy";
import type { SendAttachment } from "@repo/hooks/event-attachments";

/** A file picked for an event, and where its bytes are once they went up. */
export interface EventFile {
  file: File;
  storagePath?: string;
}

/**
 * Sends a file to an event (#7974): its bytes, then the document it is filed
 * as, which whoever the event invites can open. A second try after only the
 * filing failed files the same bytes, rather than sending them again.
 */
export function useSendEventFile(): SendAttachment<EventFile> {
  const requestUrl = useRequestDocumentUploadUrl();
  const confirm = useConfirmDocumentUpload();
  return async ({ file, storagePath }, eventId) => {
    let sent = storagePath;
    try {
      const inspected = inspectDocumentFile(file);
      if (!inspected.ok) {
        return { again: { file }, reason: inspected.description };
      }
      sent ??= await putDocumentFile(file, inspected.contentType, () =>
        requestUrl.mutateAsync({
          filename: file.name,
          content_type: inspected.contentType,
          size_bytes: file.size,
          event_id: eventId,
        }),
      );
      const filed = await confirm.mutateAsync({
        storage_path: sent,
        title: titleFromFilename(file.name),
        content_type: inspected.contentType,
        byte_size: file.size,
        effective_date: localIsoDate(new Date()),
        event_id: eventId,
      });
      if (filed) return { documentId: filed.id };
      return { again: { file, storagePath: sent }, reason: null };
    } catch (error) {
      return {
        again: { file, storagePath: sent },
        reason: errorCopy(error, "", { serverWritesForMembers: true }) || null,
      };
    }
  };
}

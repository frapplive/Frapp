import {
  useConfirmDocumentUpload,
  useRequestDocumentUploadUrl,
} from "@repo/hooks";
import { titleFromFilename } from "@repo/hooks/document-file-upload";
import type { SendAttachment } from "@repo/hooks/event-attachments";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  DOCUMENT_UPLOAD_FAILED,
  uploadDocumentPhoto,
  type SentUpload,
} from "@/lib/more/document-upload";

/** A file picked for an event, and its bytes once they are in the bucket. */
export interface EventFile {
  image: PickedImage;
  sent?: SentUpload;
}

/**
 * Sends a file to an event, web's `send-event-file.ts`: its bytes, then the
 * document it is filed as, which whoever the event invites can open. Try
 * again after only the filing failed files the same bytes.
 */
export function useSendEventFile(): SendAttachment<EventFile> {
  const requestUrl = useRequestDocumentUploadUrl();
  const confirm = useConfirmDocumentUpload();
  return async ({ image, sent }, eventId) => {
    let documentId: string | undefined;
    const result = await uploadDocumentPhoto(
      image,
      { title: titleFromFilename(image.filename), folder: null },
      {
        requestUploadUrl: (body) =>
          requestUrl.mutateAsync({ ...body, event_id: eventId }),
        confirm: async (body) => {
          const filed = await confirm.mutateAsync({
            ...body,
            event_id: eventId,
          });
          documentId = filed?.id;
        },
      },
      sent,
    );
    if (documentId) return { documentId };
    return result.status === "refused"
      ? {
          again: { image, sent: result.sent },
          // The row says it didn't upload, so only a reason is said.
          reason:
            result.reason === DOCUMENT_UPLOAD_FAILED ? null : result.reason,
        }
      : { again: { image }, reason: null };
  };
}

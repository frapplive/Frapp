import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { definitiveRefusalMessage } from "@repo/chat-core/chat-client";
import { errorCopy } from "@repo/hooks/error-copy";
import { readPreviewUpload, readSignedUpload } from "@repo/validation";
import { describeChatPhoto } from "./photo-preview";
import { putPhotoWithPreview, type PutSignedFile } from "../photo-upload";

/** The upload-URL mint: `useRequestChatUploadUrl().mutateAsync`. */
export type MintChatUpload = (input: {
  id: string;
  body: { filename: string; content_type: string; with_preview?: boolean };
}) => Promise<unknown>;

/**
 * One photo or file sent from chat, up to the bucket, on web: both trees'
 * composers go through it, so a photo sent from either draws the same.
 *
 * Describes it (size, blur and a smaller copy for readers;
 * `describeChatPhoto` never throws), mints the signed URL, PUTs the file and
 * its copy at once (a failed copy costs only the copy), and answers the
 * claim the next send carries. The path travels beside the message's words
 * and becomes a `chat_message_attachments` row on the server, never text in
 * the body (`spec/behavior/chat/README.md` § An attachment is a row).
 * Rejects when the mint or the file's PUT fails.
 */
export async function uploadChatFile({
  file,
  contentType,
  channelId,
  mint,
  put,
}: {
  file: File;
  contentType: string;
  channelId: string;
  mint: MintChatUpload;
  put: PutSignedFile;
}): Promise<OutboxAttachment> {
  const described = await describeChatPhoto(file, contentType);
  const signed = await mint({
    id: channelId,
    body: {
      filename: file.name,
      content_type: contentType,
      ...(described.preview ? { with_preview: true } : {}),
    },
  });
  const { signedUrl, storagePath } = readSignedUpload(signed);
  const previewStoragePath = await putPhotoWithPreview({
    put,
    signedUrl,
    file,
    contentType,
    previewTicket: described.preview ? readPreviewUpload(signed) : null,
    preview: described.preview,
  });
  return {
    storagePath,
    filename: file.name,
    contentType,
    byteSize: file.size,
    width: described.width,
    height: described.height,
    thumbhash: described.thumbhash,
    ...(previewStoragePath ? { previewStoragePath } : {}),
  };
}

/**
 * Why an upload failed, in words (#2199).
 *
 * The mint rethrows the API's parsed error body, a plain object, and
 * `definitiveRefusalMessage` reads it the way mobile's photo upload does. A
 * definitive refusal is the server telling the member why, and retrying
 * can't change it: a member who lost posting rights inside the channel
 * list's staleTime (the mint authorizes as a post), or a file the API
 * refuses. A 429 reads as the rate-limit sentence, a wait of a minute.
 * Anything else a retry could fix (a 5xx, no status) gets retry advice.
 *
 * A thrown `Error` is not an API body (`readSignedUpload`'s contract error,
 * the storage PUT's `SignedUploadError`, a network failure) and goes through
 * the shared `errorCopy`, which never shows a storage status or `Failed to
 * fetch`.
 */
export function uploadFailureDescription(err: unknown): string {
  if (err instanceof Error) return errorCopy(err, "Retry in a moment.");
  return definitiveRefusalMessage(err) ?? "Retry in a moment.";
}

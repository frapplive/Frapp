import type { OutboxAttachment } from "@repo/chat-core/adapters";
import { definitiveRefusalMessage } from "@repo/chat-core/chat-client";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  pickUploadLinks,
  type PickUploadLinks,
} from "@repo/hooks/pick-upload-links";
import type { ChatUploadFileBody } from "@repo/hooks/use-chat";
import { blobSource, uploadResumable } from "@repo/hooks/resumable-upload";
import {
  readPreviewUpload,
  readResumableUpload,
  readSignedUpload,
} from "@repo/validation";
import type { PreparedVideo } from "@/frapp/chat/video-prepare";
import { describeChatPhoto } from "./photo-preview";
import {
  putPhotoWithPreview,
  putPreviewCopy,
  type PutSignedFile,
} from "../photo-upload";

/** One file's upload link: its ask in a pick (`mintInPick`), or a list of one (`mintOne`). */
export type MintChatUpload = (input: {
  id: string;
  body: ChatUploadFileBody & { for_thread?: boolean };
  signal?: AbortSignal;
}) => Promise<unknown>;

/** The pick's links: `useRequestChatUploadUrls().mutateAsync`. */
export type MintChatUploads = (input: {
  id: string;
  body: { files: ChatUploadFileBody[]; for_thread?: boolean };
  signal?: AbortSignal;
}) => Promise<{ tickets: readonly unknown[] }>;

/**
 * The upload links for one pick, in one request once every file has asked
 * (Paul, 2026-12-21, #8530): see `pickUploadLinks`.
 */
export function chatPickLinks(
  count: number,
  channelId: string,
  forThread: boolean,
  mintAll: MintChatUploads,
): PickUploadLinks<ChatUploadFileBody, unknown> {
  return pickUploadLinks(count, async (files) => {
    const { tickets } = await mintAll({
      id: channelId,
      body: { files, ...(forThread ? { for_thread: true } : {}) },
    });
    return tickets;
  });
}

/**
 * File `index`'s mint within its pick. Removing the file (its `signal`)
 * stops its wait for the pick's links, so nothing it would have PUT goes up.
 */
export function mintInPick(
  pick: PickUploadLinks<ChatUploadFileBody, unknown>,
  index: number,
): MintChatUpload {
  // The pick's request carries the thread flag for all its files.
  return ({ body, signal }) => pick.mint(index, splitThread(body)[0], signal);
}

/** One file's link on its own: a list of one (a video). */
export function mintOne(mintAll: MintChatUploads): MintChatUpload {
  return async ({ id, body, signal }) => {
    const [file, forThread] = splitThread(body);
    const { tickets } = await mintAll({
      id,
      body: { files: [file], ...(forThread ? { for_thread: true } : {}) },
      signal,
    });
    return tickets[0];
  };
}

/** A file's body without the thread flag, which goes on the request. */
function splitThread({
  for_thread: forThread,
  ...file
}: ChatUploadFileBody & { for_thread?: boolean }): [
  ChatUploadFileBody,
  boolean,
] {
  return [file, forThread === true];
}

/**
 * One photo or file sent from chat, up to the bucket, on web (videos go
 * through `uploadChatVideo` below).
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
  onProgress,
  forThread = false,
  signal,
}: {
  file: File;
  contentType: string;
  channelId: string;
  mint: MintChatUpload;
  put: PutSignedFile;
  /** Told how much of the file has gone up, 0 to 1, for its ring (#8179). */
  onProgress?: (sent: number) => void;
  /** True when uploading for a thread reply (authorizes under thread permissions). */
  forThread?: boolean;
  /** Aborted when the file is removed, so a mint waiting out a 429 stops. */
  signal?: AbortSignal;
}): Promise<OutboxAttachment> {
  const described = await describeChatPhoto(file, contentType);
  const signed = await mint({
    signal,
    id: channelId,
    body: {
      filename: file.name,
      content_type: contentType,
      // The size it is about to send, so the API refuses an oversized file
      // before the PUT rather than at the claim.
      size_bytes: file.size,
      ...(described.preview ? { with_preview: true } : {}),
      ...(forThread ? { for_thread: true } : {}),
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
    onProgress,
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
 * One video sent from chat, already prepared in the browser
 * (`prepareChatVideo`: stripped of location data, measured, its first frame
 * drawn), up to the bucket (#3478).
 *
 * Mints with its size and length (the API refuses a video over 100 MB before
 * any byte moves) and asks for a poster upload beside it.
 * The poster is PUT first and is best effort, like a photo's preview: a video
 * whose poster fails still sends, as a plain tile. The video goes up Storage's
 * resumable route, which survives a dropped connection, reporting progress
 * and stopping when `signal` aborts. Rejects when the mint or the video's
 * upload fails, or when aborted.
 */
export async function uploadChatVideo({
  file,
  prepared,
  contentType,
  channelId,
  mint,
  put,
  supabaseUrl,
  signal,
  onProgress,
  forThread = false,
}: {
  file: File;
  prepared: PreparedVideo;
  contentType: string;
  channelId: string;
  mint: MintChatUpload;
  put: PutSignedFile;
  supabaseUrl: string;
  signal?: AbortSignal;
  onProgress?: (sent: number, total: number) => void;
  /** True when uploading for a thread reply (authorizes under thread permissions). */
  forThread?: boolean;
}): Promise<OutboxAttachment> {
  const signed = await mint({
    signal,
    id: channelId,
    body: {
      filename: file.name,
      content_type: contentType,
      size_bytes: prepared.blob.size,
      duration_seconds: prepared.seconds,
      ...(prepared.poster ? { with_preview: true } : {}),
      ...(forThread ? { for_thread: true } : {}),
    },
  });
  const { storagePath } = readSignedUpload(signed);
  const resumable = readResumableUpload(signed);
  if (!resumable)
    throw new Error("Upload URL response missing a resumable target.");
  const posterPath = await putPreviewCopy({
    put,
    ticket: prepared.poster ? readPreviewUpload(signed) : null,
    preview: prepared.poster,
  });
  signal?.throwIfAborted();

  await uploadResumable(
    blobSource(prepared.blob),
    {
      bucket: resumable.bucket,
      path: resumable.path,
      token: resumable.token,
      contentType,
    },
    { supabaseUrl, signal, onProgress },
  );
  return {
    storagePath,
    filename: file.name,
    contentType,
    byteSize: prepared.blob.size,
    width: prepared.width,
    height: prepared.height,
    thumbhash: prepared.thumbhash,
    durationSeconds: prepared.seconds,
    ...(posterPath ? { previewStoragePath: posterPath } : {}),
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

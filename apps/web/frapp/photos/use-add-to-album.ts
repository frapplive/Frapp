"use client";

import { useState } from "react";
import {
  useAddAlbumPhotos,
  useAlbumUploadTickets,
  useUploadSignedUrl,
  type AlbumUploadFile,
  type PhotoAlbum,
} from "@repo/hooks";
import { readPreviewUpload, readSignedUpload } from "@repo/validation";
import { describeChatPhoto } from "@/lib/chat/photo-preview";
import { putPhotoWithPreview } from "@/lib/photo-upload";

/**
 * How many photos describe or upload at once. Each describe holds a decoded
 * bitmap (about 48 MB for a 12 MP photo), so 50 at once would hold gigabytes;
 * the phone runs the same pool (`apps/mobile/lib/photos/add-photos.ts`).
 */
const UPLOADS_AT_ONCE = 4;

/** Run `work` over `items`, `limit` at a time, results in order. */
async function inPool<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const at = next++;
      results[at] = await work(items[at]!, at);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, lane),
  );
  return results;
}

/** A photo picked to upload, with the content type the allowlist resolved. */
export interface PickedUpload {
  file: File;
  contentType: string;
}

/**
 * Adds photos to an album (`spec/behavior/photos.md` § API), the steps in
 * order:
 *
 * Describing and uploading run `UPLOADS_AT_ONCE` photos at a time.
 *
 * 1. Describe each upload in the browser, as chat does for its photos
 *    (`describeChatPhoto`): its size, a ThumbHash, and a smaller JPEG copy
 *    when one is worth it.
 * 2. Ask for every upload's signed URL in one `POST /albums/upload-urls`,
 *    with a URL for the smaller copy where there is one.
 * 3. PUT each original, and its copy. A copy that fails costs only the copy:
 *    the photo is added without one and grids draw the original.
 * 4. Add the uploads and the channel picks in one `POST /albums/:id/photos`.
 *
 * Nothing is added until every original is up, so a failed upload leaves the
 * album as it was and the member's picks in place to try again.
 */
export function useAddToAlbum(): {
  run: (input: {
    albumId: string;
    uploads: readonly PickedUpload[];
    chatAttachmentIds: readonly string[];
    /** The locked channel whose readers the member was told see the album. */
    limitedToChannelId: string | null;
  }) => Promise<PhotoAlbum>;
  pending: boolean;
} {
  const tickets = useAlbumUploadTickets();
  const upload = useUploadSignedUrl();
  const add = useAddAlbumPhotos();
  const [pending, setPending] = useState(false);

  async function run({
    albumId,
    uploads,
    chatAttachmentIds,
    limitedToChannelId,
  }: {
    albumId: string;
    uploads: readonly PickedUpload[];
    chatAttachmentIds: readonly string[];
    limitedToChannelId: string | null;
  }): Promise<PhotoAlbum> {
    setPending(true);
    try {
      let uploaded: {
        storage_path: string;
        preview_storage_path: string | null;
        width: number | null;
        height: number | null;
        thumbhash: string | null;
      }[] = [];
      if (uploads.length > 0) {
        const described = await inPool(uploads, UPLOADS_AT_ONCE, (pick) =>
          describeChatPhoto(pick.file, pick.contentType),
        );
        const files: AlbumUploadFile[] = uploads.map((pick, i) => ({
          filename: pick.file.name,
          content_type: pick.contentType,
          size_bytes: pick.file.size,
          with_preview: described[i]?.preview != null,
        }));
        const minted = await tickets.mutateAsync(files);
        uploaded = await inPool(uploads, UPLOADS_AT_ONCE, async (pick, i) => {
          const ticket = minted[i];
          const { signedUrl, storagePath } = readSignedUpload(ticket);
          const description = described[i];
          const previewPath = await putPhotoWithPreview({
            put: upload.mutateAsync,
            signedUrl,
            file: pick.file,
            contentType: pick.contentType,
            previewTicket: readPreviewUpload(ticket),
            preview: description?.preview,
          });
          return {
            storage_path: storagePath,
            preview_storage_path: previewPath,
            width: description?.width ?? null,
            height: description?.height ?? null,
            thumbhash: description?.thumbhash ?? null,
          };
        });
      }
      return await add.mutateAsync({
        albumId,
        ...(uploaded.length > 0 ? { uploads: uploaded } : {}),
        ...(chatAttachmentIds.length > 0
          ? { chat_attachment_ids: [...chatAttachmentIds] }
          : {}),
        // Null too: the member was told of no locked channel.
        limited_to_channel_id: limitedToChannelId,
      });
    } finally {
      setPending(false);
    }
  }

  return { run, pending };
}

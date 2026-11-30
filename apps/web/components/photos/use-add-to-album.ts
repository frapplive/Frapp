"use client";

import { useState } from "react";
import {
  putSignedUpload,
  useAddAlbumPhotos,
  useAlbumUploadTickets,
  useUploadSignedUrl,
  type AlbumUploadFile,
  type PhotoAlbum,
} from "@repo/hooks";
import { readPreviewUpload, readSignedUpload } from "@repo/validation";
import { describeChatPhoto } from "@/lib/chat/photo-preview";

/** A photo picked to upload, with the content type the allowlist resolved. */
export interface PickedUpload {
  file: File;
  contentType: string;
}

/**
 * Adds photos to an album (`spec/behavior/photos.md` § API), the steps in
 * order:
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
  }: {
    albumId: string;
    uploads: readonly PickedUpload[];
    chatAttachmentIds: readonly string[];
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
        const described = await Promise.all(
          uploads.map((pick) => describeChatPhoto(pick.file, pick.contentType)),
        );
        const files: AlbumUploadFile[] = uploads.map((pick, i) => ({
          filename: pick.file.name,
          content_type: pick.contentType,
          size_bytes: pick.file.size,
          with_preview: described[i]?.preview != null,
        }));
        const minted = await tickets.mutateAsync(files);
        uploaded = await Promise.all(
          uploads.map(async (pick, i) => {
            const ticket = minted[i];
            const { signedUrl, storagePath } = readSignedUpload(ticket);
            const description = described[i];
            const previewTicket = readPreviewUpload(ticket);
            const [, previewPath] = await Promise.all([
              upload.mutateAsync({
                signedUrl,
                file: pick.file,
                contentType: pick.contentType,
              }),
              previewTicket && description?.preview
                ? putSignedUpload({
                    signedUrl: previewTicket.signedUrl,
                    body: description.preview,
                    contentType: "image/jpeg",
                  }).then(
                    () => previewTicket.storagePath,
                    () => null,
                  )
                : Promise.resolve(null),
            ]);
            return {
              storage_path: storagePath,
              preview_storage_path: previewPath,
              width: description?.width ?? null,
              height: description?.height ?? null,
              thumbhash: description?.thumbhash ?? null,
            };
          }),
        );
      }
      return await add.mutateAsync({
        albumId,
        ...(uploaded.length > 0 ? { uploads: uploaded } : {}),
        ...(chatAttachmentIds.length > 0
          ? { chat_attachment_ids: [...chatAttachmentIds] }
          : {}),
      });
    } finally {
      setPending(false);
    }
  }

  return { run, pending };
}

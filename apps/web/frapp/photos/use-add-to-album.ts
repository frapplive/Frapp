"use client";

import {
  canRetryUpload,
  canTryAgain,
  useAddAlbumPhotos,
  useAlbumUploadTickets,
  useUploadSignedUrl,
} from "@repo/hooks";
import {
  PHOTOS_AT_ONCE,
  addPhotosToAlbum,
  type AlbumAddEnd,
} from "@repo/hooks/add-to-album";
import { readPreviewUpload, readSignedUpload } from "@repo/validation";
import { describeChatPhoto } from "@/lib/chat/photo-preview";
import { putPhotoWithPreview } from "@/lib/photo-upload";

/** A photo picked to upload, with the content type the allowlist resolved. */
export interface PickedUpload {
  file: File;
  contentType: string;
}

/**
 * Adds photos to an album (`addPhotosToAlbum`), with the browser's own parts:
 * how it describes a photo, as chat does for its photos, and how it PUTs one.
 * A smaller copy that fails costs only the copy: the photo is added without
 * one and grids draw the original.
 */
export function useAddToAlbum() {
  const tickets = useAlbumUploadTickets();
  const put = useUploadSignedUrl();
  const add = useAddAlbumPhotos();

  return <Upload extends PickedUpload>(
    {
      uploads,
      ...to
    }: {
      albumId: string;
      uploads: readonly Upload[];
      chatAttachmentIds: readonly string[];
      /** The locked channel whose readers the member was told see the album. */
      limitedToChannelId: string | null;
    },
    /** True once the chapter or the account it began in was left. */
    stopped: () => boolean,
  ): Promise<AlbumAddEnd<Upload, unknown>> => {
    // Photos in a row lost to the connection, or to a server that is down.
    // Each was already tried again (`query-provider.tsx`), so once as many as
    // go at once are lost, the rest come back unsent: they'd only wait it out.
    let unanswered = 0;
    let lastError: unknown;
    return addPhotosToAlbum(
      { ...to, photos: uploads },
      {
        describe: ({ file, contentType }) =>
          describeChatPhoto(file, contentType),
        file: ({ file, contentType }, { preview }) => ({
          filename: file.name,
          content_type: contentType,
          size_bytes: file.size,
          with_preview: preview !== null,
        }),
        requestTickets: tickets.mutateAsync,
        upload: async ({ file, contentType }, { preview }, link) => {
          if (unanswered >= PHOTOS_AT_ONCE) {
            return { why: lastError, retryable: true };
          }
          try {
            const ticket = await link();
            const { signedUrl, storagePath } = readSignedUpload(ticket);
            const previewStoragePath = await putPhotoWithPreview({
              put: put.mutateAsync,
              signedUrl,
              file,
              contentType,
              previewTicket: readPreviewUpload(ticket),
              preview,
            });
            unanswered = 0;
            return { storagePath, previewStoragePath };
          } catch (error) {
            unanswered = canTryAgain(error) ? unanswered + 1 : 0;
            lastError = error;
            return { why: error, retryable: canRetryUpload(error) };
          }
        },
        add: add.mutateAsync,
        stopped,
      },
    );
  };
}

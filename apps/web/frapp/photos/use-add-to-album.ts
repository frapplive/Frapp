"use client";

import {
  canRetryUpload,
  useAddAlbumPhotos,
  useAlbumUploadTickets,
  useUploadSignedUrl,
} from "@repo/hooks";
import { addPhotosToAlbum, type AlbumAddEnd } from "@repo/hooks/add-to-album";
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
  ): Promise<AlbumAddEnd<Upload, unknown>> =>
    addPhotosToAlbum(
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
            return { storagePath, previewStoragePath };
          } catch (error) {
            return { why: error, retryable: canRetryUpload(error) };
          }
        },
        add: add.mutateAsync,
        stopped,
      },
    );
}

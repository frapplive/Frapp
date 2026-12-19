"use client";

import { putSignedUpload, useRequestAskPhotoUpload } from "@repo/hooks";
import {
  ASK_ATTACH_COPY,
  PHOTO_MAX_EDGE,
  inspectUploadFile,
  readSignedUpload,
  type AskPhotoType,
} from "@repo/validation";
import { downscaleImage } from "../../lib/downscale-image";

/**
 * A photo for an Ask question from the browser (#8327): shrunk to a photo's
 * bound (`PHOTO_MAX_EDGE`) as JPEG, then PUT to the link the API mints. The
 * phone's twin picks and shrinks with its own picker (`ask-attach.tsx`).
 *
 * Returns the upload to hand `useAskPhotos().add`, which resolves the path
 * the question sends the photo by; or null for a file that isn't a photo
 * Ask takes, so the caller can say why.
 */
export function useAskPhotoUpload() {
  const request = useRequestAskPhotoUpload();
  return (file: File): (() => Promise<string>) | null => {
    const inspected = inspectUploadFile("image", file);
    if (!inspected.ok) return null;
    return async () => {
      const image = await downscaleImage(
        {
          body: file,
          filename: file.name,
          contentType: inspected.contentType,
        },
        { keepAlpha: false, maxEdge: PHOTO_MAX_EDGE },
      );
      const ticket = await request.mutateAsync({
        content_type: image.contentType as AskPhotoType,
        size_bytes: image.body.size,
        filename: image.filename,
      });
      const { signedUrl, storagePath } = readSignedUpload(ticket);
      await putSignedUpload({
        signedUrl,
        body: image.body,
        contentType: image.contentType,
        describeRejection: () => ASK_ATTACH_COPY.photoFailed,
      });
      return storagePath;
    };
  };
}

/** The files a paste or a pick holds that are images, in order. */
export function imageFilesOf(files: FileList | readonly File[] | null): File[] {
  return Array.from(files ?? []).filter((file) =>
    file.type.startsWith("image/"),
  );
}

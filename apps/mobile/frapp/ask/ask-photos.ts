import { useRef } from "react";
import { useRequestAskPhotoUpload, type useAskPhotos } from "@repo/hooks";
import {
  ASK_ATTACH_COPY,
  MAX_UPLOAD_LABEL,
  type AskPhotoType,
} from "@repo/validation";
import { offerCameraSettings } from "@/lib/camera-settings";
import {
  pickImages,
  takeImage,
  uploadPickedImage,
  type PickedImage,
} from "@/lib/chat/attachment-upload";

/**
 * Photos for an Ask question on the phone (#8327; Paul, 2026-12-19: "let user
 * send images"): Photo picks from the library, Take a photo opens the camera.
 * Each is re-encoded as a JPEG by the picker's own pipeline, whatever its
 * type (`jpeg`), shrunk to `PHOTO_MAX_EDGE` with its metadata left on the
 * phone, so the model is never handed a tall screenshot it refuses, put on the field at
 * once and uploaded while the member types (`useAskPhotos`). Web's twin is
 * `apps/web/frapp/ask/ask-photo-upload.ts`.
 */

/** The library's refusals, in Ask's words. */
const PICK_COPY = {
  askAccess: "Frapp needs access to your photos to attach one.",
  settingsAccess: "Allow photo access for Frapp in Settings to attach a photo.",
  type: ASK_ATTACH_COPY.photoRefused,
  size: `That photo is over ${MAX_UPLOAD_LABEL}.`,
};

/**
 * Pick or take photos and put each on the field. Resolves the sentence to
 * show when one was refused, or null. Never rejects; a second press while
 * the picker is up does nothing.
 */
export function useAskPhotoPick(photos: ReturnType<typeof useAskPhotos>) {
  const request = useRequestAskPhotoUpload();
  const picking = useRef(false);
  const upload = (image: PickedImage) => async () => {
    const result = await uploadPickedImage(image, (body) =>
      request.mutateAsync({
        // The picker gates on the `image` kind: these four types only.
        content_type: body.content_type as AskPhotoType,
        size_bytes: body.size_bytes,
        filename: body.filename,
      }),
    );
    if (result.status !== "uploaded") throw new Error(ASK_ATTACH_COPY.photoFailed);
    return result.image.storagePath;
  };
  return async (source: "library" | "camera"): Promise<string | null> => {
    if (picking.current || photos.room === 0) return null;
    picking.current = true;
    try {
      if (source === "camera") {
        const shot = await takeImage({ kind: "image", jpeg: true, copy: PICK_COPY });
        if (shot.status === "picked") {
          photos.add(shot.image.uri, upload(shot.image));
        } else if (shot.status === "blocked") {
          offerCameraSettings(shot.reason);
        } else if (shot.status === "refused") {
          return shot.reason;
        }
        return null;
      }
      const picked = await pickImages(
        { kind: "image", jpeg: true, copy: PICK_COPY },
        photos.room,
      );
      if (picked.status === "refused") return picked.reason;
      if (picked.status !== "picked") return null;
      for (const image of picked.images) {
        photos.add(image.uri, upload(image));
      }
      return picked.refused;
    } finally {
      picking.current = false;
    }
  };
}

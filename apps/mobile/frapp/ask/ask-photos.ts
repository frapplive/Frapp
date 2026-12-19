import { useRef, useState } from "react";
import { useRequestAskPhotoUpload, type useAskPhotos } from "@repo/hooks";
import {
  ASK_ATTACH_COPY,
  MAX_UPLOAD_LABEL,
  type AskPhotoType,
} from "@repo/validation";
import { offerCameraSettings } from "@/lib/camera-settings";
import {
  pickPhotos,
  preparePickedPhoto,
  takeChatPhoto,
  uploadPickedImage,
  type ImagePickOptions,
  type PickedChatPhoto,
} from "@/lib/chat/attachment-upload";
import { recordPhotoPick } from "@/lib/photo-pick-event";

/**
 * Photos for an Ask question on the phone (#8327; Paul, 2026-12-19: "let user
 * send images"): Photo picks from the library, Take a photo opens the camera.
 * Each is on the field the moment the picker hands it back, drawn from the
 * picker's own file; then, while the member types, it is re-encoded as a JPEG
 * whatever its type (`jpeg`), shrunk to `PHOTO_MAX_EDGE` with its metadata
 * left on the phone, so the model is never handed a tall screenshot it
 * refuses, and uploaded (`useAskPhotos`). Until 2026-12-19 the re-encode ran
 * before the photo showed, a second or more per photo with nothing on the
 * field. Web's twin is `apps/web/frapp/ask/ask-photo-upload.ts`.
 */

/** The library's refusals, in Ask's words. */
const PICK_COPY = {
  askAccess: "Frapp needs access to your photos to attach one.",
  settingsAccess: "Allow photo access for Frapp in Settings to attach a photo.",
  type: ASK_ATTACH_COPY.photoRefused,
  size: `That photo is over ${MAX_UPLOAD_LABEL}.`,
};

/** Every Ask photo: gated on the `image` kind, re-encoded as a JPEG. */
const PICK_OPTIONS: ImagePickOptions = {
  kind: "image",
  jpeg: true,
  copy: PICK_COPY,
};

/**
 * Pick or take photos and put each on the field. `pick` resolves the sentence
 * to show when the library or camera was refused, or null; a photo the gate
 * turns away after it showed says why through `onRefused`, and its tile
 * reads as not uploaded. Never rejects; a second press while the picker is
 * up does nothing. `pending` holds while the picker is open and its photos
 * are still coming, for the tile that holds their place.
 */
export function useAskPhotoPick(
  photos: ReturnType<typeof useAskPhotos>,
  onRefused: (reason: string) => void,
) {
  const request = useRequestAskPhotoUpload();
  const picking = useRef(false);
  const [pending, setPending] = useState(false);
  const upload = (photo: PickedChatPhoto) => async () => {
    const prepared = await preparePickedPhoto(photo, PICK_OPTIONS);
    if (prepared.status !== "picked") {
      onRefused(prepared.reason);
      throw new Error(prepared.reason);
    }
    const result = await uploadPickedImage(prepared.image, (body) =>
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
  const pick = async (source: "library" | "camera"): Promise<string | null> => {
    if (picking.current || photos.room === 0) return null;
    picking.current = true;
    setPending(true);
    const openedAt = Date.now();
    try {
      const result =
        source === "camera"
          ? await takeChatPhoto()
          : await pickPhotos(PICK_OPTIONS, photos.room);
      recordPhotoPick("ask", source, openedAt, result);
      if (result.status === "picked") {
        for (const photo of result.photos) {
          photos.add(photo.previewUri, upload(photo));
        }
      } else if (result.status === "blocked") {
        offerCameraSettings(result.reason);
      } else if (result.status === "refused") {
        return result.reason;
      }
      return null;
    } finally {
      picking.current = false;
      // In the same batch as the photos added above: no gap between the
      // tile that held their place and the photos.
      setPending(false);
    }
  };
  return { pick, pending };
}

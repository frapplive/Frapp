import { useRequestAskPhotoUpload, type useAskPhotos } from "@repo/hooks";
import {
  ASK_ATTACH_COPY,
  MAX_UPLOAD_LABEL,
  type AskPhotoType,
} from "@repo/validation";
import {
  pickPhotos,
  preparePickedPhoto,
  takeChatPhoto,
  uploadPickedImage,
  type ImagePickOptions,
  type PickedChatPhoto,
} from "@/lib/chat/attachment-upload";
import { usePhotoPick } from "@/lib/photo-pick";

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
 * Pick or take photos and put each on the field (`usePhotoPick`, shared with
 * the chat composer). `pick` resolves the sentence to show when the library
 * or camera was refused, or null; a photo the gate turns away after it
 * showed comes off the field and says why through `onRefused`. Never
 * rejects; a second press while the picker is up does nothing. Send waits
 * while `pending`, a tile holds the photos' place while `coming`, and
 * `landed` counts picks that reached the field.
 */
export function useAskPhotoPick(
  photos: ReturnType<typeof useAskPhotos>,
  onRefused: (reason: string) => void,
) {
  const request = useRequestAskPhotoUpload();
  const photoPick = usePhotoPick("ask");
  const put = (photo: PickedChatPhoto) => {
    // The photo's chip, known once it is on the field. A photo the gate
    // turns away comes off again and the note over the box says why, so a
    // refused photo never sits on the field as one to try again.
    let chip: string | null = null;
    chip = photos.add(photo.previewUri, async () => {
      const prepared = await preparePickedPhoto(photo, PICK_OPTIONS);
      if (prepared.status !== "picked") {
        onRefused(prepared.reason);
        if (chip) photos.remove(chip);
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
      if (result.status !== "uploaded") {
        throw new Error(ASK_ATTACH_COPY.photoFailed);
      }
      return result.image.storagePath;
    });
  };
  const pick = (source: "library" | "camera"): Promise<string | null> => {
    if (photos.room === 0) return Promise.resolve(null);
    return photoPick.run(
      source,
      source === "camera"
        ? takeChatPhoto
        : (opened) => pickPhotos(PICK_OPTIONS, photos.room, opened),
      (picked) => picked.forEach(put),
    );
  };
  const { pending, coming, landed } = photoPick;
  return { pick, pending, coming, landed };
}

import { useState } from "react";
import { SaveFormat } from "expo-image-manipulator";
import { useConfirmAvatar, useRequestAvatarUploadUrl } from "@repo/hooks";
import { START_WORDS } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  pickProfilePhoto,
  setPickedProfilePhoto,
} from "@/lib/more/profile-photo";
import { withImage } from "@/lib/render-image";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { errorToast } from "@repo/ui/phone/toast";

/** As wide as the largest frame on the wall is drawn, on the sharpest phone. */
const PRINT = 336;

/**
 * Your photo, picked before you are in a chapter: it goes in your frame at
 * once and stays on the phone, since a photo is kept in a chapter's folder,
 * and `send` sets it once there is one.
 */
export function useHeldPhoto() {
  const requestUrl = useRequestAvatarUploadUrl();
  const confirm = useConfirmAvatar();
  const [picking, setPicking] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  useFailureToast(refused, { track: "start: photo refused" });
  const [held, setHeld] = useState<{
    image: PickedImage;
    print: string | null;
  } | null>(null);

  return {
    picking,
    /** It, as the drawing can show it. */
    print: held?.print ?? null,
    picked: held !== null,
    async pick() {
      if (picking) return;
      setPicking(true);
      setRefused(null);
      const result = await pickProfilePhoto();
      if (result.status === "picked") {
        const { image } = result;
        // Held before it is drawn: it is theirs to send from this moment.
        setHeld({ image, print: null });
        setHeld({ image, print: await printOf(image) });
      } else if (result.status === "refused") setRefused(result.reason);
      setPicking(false);
    },
    /**
     * Never in the way: a photo that fails is said so, and can be set later. The
     * reason is left out, since the pick already refused a picture that can't
     * be one, and what is left says to try again where nothing can.
     */
    async send() {
      if (!held) return;
      const result = await setPickedProfilePhoto(held.image, {
        requestUploadUrl: requestUrl.mutateAsync,
        confirm: confirm.mutateAsync,
      });
      if (result.status === "refused") {
        errorToast({
          line: START_WORDS.photoFailed,
          track: "start: photo failed",
        });
      }
    },
  };
}

export type HeldPhoto = ReturnType<typeof useHeldPhoto>;

/** The drawing's page can't read a file on the phone, so it is handed the picture. */
async function printOf(image: PickedImage): Promise<string | null> {
  try {
    // The picker crops it square, so its edge is its width.
    const { base64 } = await withImage(image.uri, null, (photo) =>
      withImage(
        photo,
        { width: photo.width, height: photo.height, edge: PRINT },
        (print) =>
          print.saveAsync({
            base64: true,
            compress: 0.8,
            format: SaveFormat.JPEG,
          }),
      ),
    );
    return base64 ? `data:image/jpeg;base64,${base64}` : null;
  } catch {
    return null;
  }
}

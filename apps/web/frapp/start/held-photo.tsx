"use client";

import { useRef, useState } from "react";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { acceptAttribute, START_WORDS } from "@repo/validation";
import { photoToSend, useSendPhoto } from "../profile/photo-change";
import { errorToast } from "@repo/ui/web/toast";

/** As wide as the largest frame on the wall is drawn, on the sharpest screen. */
const PRINT = 336;

/**
 * Your photo, picked before you are in a chapter: it goes in your frame at
 * once and stays in the browser, since a photo is kept in a chapter's folder,
 * and `send` sets it once there is one.
 */
export function useHeldPhoto() {
  const sendPhoto = useSendPhoto();
  const input = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [held, setHeld] = useState<{
    photo: NonNullable<ReturnType<typeof photoToSend>>;
    print: string | null;
  } | null>(null);

  async function take(file: File) {
    const photo = photoToSend(file);
    if (!photo) return;
    setPicking(true);
    // Held before it is drawn: it is theirs to send from this moment.
    setHeld({ photo, print: null });
    const print = await printOf(file);
    setHeld((now) => (now?.photo === photo ? { photo, print } : now));
    setPicking(false);
  }

  return {
    picking,
    /** It, as the drawing can show it. */
    print: held?.print ?? null,
    picked: held !== null,
    pick: () => input.current?.click(),
    /** Never in the way: a photo that fails is said so, and can be set later. */
    async send() {
      if (!held) return;
      try {
        await sendPhoto(held.photo);
      } catch {
        errorToast({
          line: START_WORDS.photoFailed,
          track: "start: photo failed",
        });
      }
    },
    /** Mounted by the step that offers it. */
    input: (
      <input
        ref={input}
        type="file"
        hidden
        accept={acceptAttribute("image")}
        aria-label={WORDS.uploadPhoto}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void take(file);
        }}
      />
    ),
  };
}

export type HeldPhoto = ReturnType<typeof useHeldPhoto>;

/** Small enough to hand to the drawing, and the right way up. */
async function printOf(file: File): Promise<string | null> {
  try {
    const image = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(1, PRINT / Math.min(image.width, image.height));
    const print = document.createElement("canvas");
    print.width = Math.round(image.width * scale);
    print.height = Math.round(image.height * scale);
    const pen = print.getContext("2d");
    pen?.drawImage(image, 0, 0, print.width, print.height);
    image.close();
    return print.toDataURL("image/jpeg", 0.8);
  } catch {
    return null;
  }
}

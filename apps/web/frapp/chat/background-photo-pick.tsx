"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  CHAPTER_PROFILE_WORDS,
  chatBackgroundErrorCopy,
  type ChatBackgroundPhotoInput,
} from "@repo/hooks";
import { chapterProfileOfflineRefusal } from "@repo/hooks/chapter-profile-model";
import { acceptAttribute, inspectUploadFile } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { errorToast, tellAs } from "@repo/ui/web/toast";

/** The picker's value that asks for a photo first. */
const PHOTO = "photo";

/**
 * A chat background pick on web (#3973, #4031), one flow for the chapter
 * default (Settings, Chapter profile, Chat background) and a channel's own
 * (its details), as the phone shares `saveChatBackgroundPick`: a pick saves
 * at once; Photo, and Replace photo once a photo is set, ask for one first,
 * check it (`inspectUploadFile`) and upload it with the save. Offline it
 * saves nothing and says why; a save that fails says why, and the pick goes
 * back. Render `fileInput` once, anywhere in the view.
 */
export function useBackgroundPick<T extends string>(
  save: (value: T, photo?: ChatBackgroundPhotoInput) => Promise<unknown>,
): {
  /** The value being saved, drawn in place of the stored one meanwhile. */
  picking: T | null;
  pick: (value: T) => void;
  /** Asks for a new photo over the one set. */
  replacePhoto: () => void;
  fileInput: ReactNode;
} {
  const { isOffline } = useNetwork();
  const refuseOffline = chapterProfileOfflineRefusal(
    isOffline,
    tellAs("background-photo-pick: line"),
  );
  const input = useRef<HTMLInputElement | null>(null);
  const [picking, setPicking] = useState<T | null>(null);

  const run = (value: T, photo?: ChatBackgroundPhotoInput) => {
    setPicking(value);
    save(value, photo)
      .catch((error: unknown) =>
        errorToast({
          line: chatBackgroundErrorCopy(error),
          track: "background-photo-pick: chat background error copy",
        }),
      )
      .finally(() => setPicking(null));
  };
  const askPhoto = () => {
    if (refuseOffline()) return;
    input.current?.click();
  };
  const pick = (value: T) => {
    if (value === PHOTO) {
      askPhoto();
      return;
    }
    if (refuseOffline()) return;
    run(value);
  };

  const fileInput = (
    <input
      ref={input}
      type="file"
      hidden
      accept={acceptAttribute("image")}
      aria-label={CHAPTER_PROFILE_WORDS.photo}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        const inspected = inspectUploadFile("image", file);
        if (!inspected.ok) {
          errorToast({
            line:
              inspected.reason === "size"
                ? CHAPTER_PROFILE_WORDS.photoTooLarge
                : CHAPTER_PROFILE_WORDS.photoWrongType,
          });
          return;
        }
        run(PHOTO as T, {
          body: file,
          filename: file.name,
          contentType: inspected.contentType,
        });
      }}
    />
  );

  return { picking, pick, replacePhoto: askPhoto, fileInput };
}

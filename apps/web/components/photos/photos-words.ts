import { ALBUM_ADD_MAX, MAX_UPLOAD_LABEL } from "@repo/validation";

/**
 * Words the web's Photos screens need that `PHOTOS_COPY`
 * (`@repo/validation` `photo-albums.ts`) doesn't carry yet: the failures and
 * the add's limits. They belong there beside the rest, so the phone says the
 * same at the same moment (rulebook § 6); until they move, they live here.
 */
export const PHOTOS_WEB_COPY = {
  createFailed: "Couldn't create the album. Try again.",
  renameFailed: "Couldn't rename the album. Try again.",
  deleteFailed: "Couldn't delete the album. Try again.",
  coverFailed: "Couldn't change the cover. Try again.",
  removeFailed: "Couldn't remove the photo. Try again.",
  addFailed: "Couldn't add the photos. Try again.",
  tooMany: `Up to ${ALBUM_ADD_MAX} photos at a time.`,
  skipped: `Some files weren't added. Photos can be JPEG, PNG, GIF or WebP, up to ${MAX_UPLOAD_LABEL}.`,
  pickCover: "Pick a photo for the cover.",
  cancel: "Cancel",
} as const;

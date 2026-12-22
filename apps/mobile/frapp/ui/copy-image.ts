import { useState } from "react";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { maybeSeeThrough } from "@repo/chat-core/attachments";
import {
  CopyImageError,
  type CopyImageStep,
  runImageCopy,
} from "@repo/chat-core/copy-image";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { PHOTO_MAX_EDGE, PHOTOS_COPY } from "@repo/validation";
import { downloadRemoteFile, headerValue } from "@/lib/share-remote-file";
import type { PhotoAction } from "./photo-pages";
import { errorToast, toast } from "./toast";

/** A photo to copy: a chat photo, an album's, a task's. */
export type CopyablePhoto = {
  /** Names its cache folder, and what a second press is held against. */
  id: string;
  /** Its signed URL. */
  url: string;
  /** Its declared type, where the read carries one (chat). */
  contentType?: string | null;
};

const CACHE_FOLDER = "photo-copy";

/** JPEG quality of a photograph's copy: no loss a person sees. */
const COPY_JPEG_QUALITY = 0.9;

/**
 * The photo in the file at `uri` as the base64 the clipboard takes. It is
 * redrawn first, which stands it upright (Android's clipboard ignores the
 * turn a camera writes in the file) and leaves its location behind, at the
 * size the phone sends its own photos in (`PHOTO_MAX_EDGE`).
 */
async function toPicture(uri: string, type: string): Promise<string> {
  let image = await ImageManipulator.manipulate(uri).renderAsync();
  if (Math.max(image.width, image.height) > PHOTO_MAX_EDGE) {
    image = await ImageManipulator.manipulate(image)
      .resize(
        image.width >= image.height
          ? { width: PHOTO_MAX_EDGE }
          : { height: PHOTO_MAX_EDGE },
      )
      .renderAsync();
  }
  const drawn = await image.saveAsync({
    base64: true,
    ...(maybeSeeThrough(type)
      ? { format: SaveFormat.PNG }
      : { format: SaveFormat.JPEG, compress: COPY_JPEG_QUALITY }),
  });
  drop(drawn.uri);
  if (!drawn.base64) throw new Error("the photo made no picture");
  return drawn.base64;
}

/** The clipboard keeps its own copy, so the cached one is done with. */
function drop(uri: string) {
  void FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => undefined);
}

/** Copies this far, so two never share a cached file. */
let copies = 0;

/** Puts one photo on the clipboard as a picture, or throws the step it broke at. */
async function writeImage(
  photo: CopyablePhoto,
  isLatest: () => boolean,
): Promise<void> {
  let step: CopyImageStep = "download";
  try {
    const file = await downloadRemoteFile(
      { key: `${photo.id}-${(copies += 1)}`, url: photo.url, name: "photo" },
      CACHE_FOLDER,
    );
    if (!file) throw new Error("the photo couldn't be downloaded");
    step = "convert";
    const type =
      photo.contentType ?? headerValue(file.headers, "content-type") ?? "";
    const picture = await toPicture(file.uri, type).finally(() =>
      drop(file.uri),
    );
    step = isLatest() ? "refused" : "replaced";
    if (step === "replaced") throw new Error("something newer was copied");
    await Clipboard.setImageAsync(picture);
  } catch {
    throw new CopyImageError(step);
  }
}

/**
 * Copy Image (#8634): puts one photo on the clipboard, ready to paste into
 * another app, and says so in a toast, or says it couldn't. A message's
 * press-and-hold sheet, an album photo's and the photo viewers all copy
 * through here; web's twin is `apps/web/frapp/ui/copy-image.ts`, and what
 * both share is `@repo/chat-core/copy-image`. Recorded as `copied` under
 * "Copy Image", never with the link. Settles once the toast is up, for a
 * button that shows it is busy.
 */
export function copyImage(photo: CopyablePhoto): Promise<void> {
  return runImageCopy(photo.id, (isLatest) => writeImage(photo, isLatest), {
    copying: () => void toast({ line: PHOTOS_COPY.copyingImage }),
    copied: () => void toast({ line: PHOTOS_COPY.imageCopied }),
    failed: () =>
      void errorToast({
        line: PHOTOS_COPY.copyImageFailed,
        track: "copy-image: failed",
        retry: () => void copyImage(photo),
      }),
    record: (result) =>
      captureUiEvent("copied", { target: PHOTOS_COPY.copyImage, ...result }),
  });
}

/**
 * Copy Image, in a photo viewer's glass bar and menu (`PhotoPages`
 * `actions`), beside Save: the chat, album and task viewers all have it.
 * None while no photo is shown, or while its link is still being read. It
 * is busy while its photo is on the way.
 */
export function useCopyImageAction(
  photo: CopyablePhoto | null,
): PhotoAction | null {
  const [busyId, setBusyId] = useState<string | null>(null);
  if (!photo) return null;
  return {
    symbol: "copy",
    label: PHOTOS_COPY.copyImage,
    busy: busyId === photo.id,
    onPress: () => {
      setBusyId(photo.id);
      void copyImage(photo).finally(() =>
        setBusyId((now) => (now === photo.id ? null : now)),
      );
    },
  };
}

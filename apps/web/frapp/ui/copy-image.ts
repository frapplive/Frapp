import { CopyImageError, runImageCopy } from "@repo/chat-core/copy-image";
import { useCopyImageAction } from "@repo/hooks/use-copy-image-action";
import { captureUiEvent } from "@repo/observability/identified-posthog";
import { PHOTO_MAX_EDGE, PHOTOS_COPY } from "@repo/validation";
import { drawnAs } from "@/lib/chat/photo-preview";
import type { PhotoAction } from "@repo/ui/web/photo-viewer";
import { errorToast, toast } from "@repo/ui/web/toast";

/** The only picture type every browser's clipboard takes. */
const CLIPBOARD_TYPE = "image/png";

/**
 * Whether this browser can put a picture on the clipboard, for drawing the
 * control: an older Firefox, and a page without a secure context, can't.
 */
export function canCopyImages(): boolean {
  return (
    typeof ClipboardItem === "function" &&
    typeof navigator.clipboard?.write === "function"
  );
}

/** The photo as a PNG, upright, its first frame where it moves. */
async function toPng(photo: Blob): Promise<Blob> {
  if (photo.type === CLIPBOARD_TYPE) return photo;
  const bitmap = await createImageBitmap(photo, {
    imageOrientation: "from-image",
  });
  try {
    // A camera's full-size photo makes a PNG of tens of megabytes: it is
    // copied at the size the phone sends its photos in. Download has it whole.
    const png = await drawnAs(
      CLIPBOARD_TYPE,
      bitmap,
      bitmap.width,
      bitmap.height,
      PHOTO_MAX_EDGE,
    );
    if (!png) throw new Error("the photo made no PNG");
    return png;
  } finally {
    bitmap.close();
  }
}

/** The photo at `url`, ready for the clipboard, or the step it broke at. */
async function readPicture(
  url: string,
  isLatest: () => boolean,
): Promise<Blob> {
  let step: "download" | "convert" = "download";
  let picture: Blob;
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const photo = await response.blob();
    step = "convert";
    picture = await toPng(photo);
  } catch {
    throw new CopyImageError(step);
  }
  if (!isLatest()) throw new CopyImageError("replaced");
  return picture;
}

/**
 * Puts the photo at `url` on the clipboard as a picture. The write starts
 * inside the press, holding a promise of the picture, because Safari
 * refuses one that starts after the download.
 */
async function writeImage(url: string, isLatest: () => boolean): Promise<void> {
  let broke: unknown = null;
  const picture = readPicture(url, isLatest);
  // Kept here, because the clipboard rejects with an error of its own. It
  // also handles a picture that fails after the clipboard refused at once.
  picture.catch((error: unknown) => {
    broke = error;
  });
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ [CLIPBOARD_TYPE]: picture }),
    ]);
  } catch {
    throw broke ?? new CopyImageError("refused");
  }
}

/**
 * Copy Image (#8634): puts one photo (its signed link) on the clipboard,
 * ready to paste into another app, and says so in a toast, or says it
 * couldn't. A chat photo's menu, an album photo's and the photo viewers all
 * copy through here; the phone's twin is
 * `apps/mobile/frapp/ui/copy-image.ts`, and what both share is
 * `@repo/chat-core/copy-image`. Recorded as `copied` under "Copy Image",
 * never with the link. Settles once the toast is up, for a button that
 * shows it is busy.
 */
export function copyImage(url: string): Promise<void> {
  return runImageCopy(url, (isLatest) => writeImage(url, isLatest), {
    copying: () => toast({ line: PHOTOS_COPY.copyingImage }),
    copied: () => toast({ line: PHOTOS_COPY.imageCopied }),
    failed: () =>
      void errorToast({
        line: PHOTOS_COPY.copyImageFailed,
        track: "copy-image: failed",
        retry: () => void copyImage(url),
      }),
    record: (result) =>
      captureUiEvent("copied", { target: PHOTOS_COPY.copyImage, ...result }),
  });
}

/**
 * Copy Image in a photo viewer's top bar, beside Download (`PhotoViewer`
 * `actions`): the chat, album and task viewers all have it (#8634). The
 * desktop app has no right-click menu of its own over a photo, so this is
 * the way in there. None where the browser can't copy a picture; busy while
 * a photo is on its way to the clipboard, and until its link is read.
 */
export function useCopyImage(url: string | null): PhotoAction | null {
  const action = useCopyImageAction(url, () => copyImage(url ?? ""));
  return canCopyImages() ? action : null;
}

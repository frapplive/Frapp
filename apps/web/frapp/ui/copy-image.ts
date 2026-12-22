import { captureUiEvent } from "@repo/observability/identified-posthog";
import { PHOTO_MAX_EDGE, PHOTOS_COPY } from "@repo/validation";
import { fitted } from "@/lib/chat/photo-preview";
import { toast } from "./toast";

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
    const box = fitted(bitmap.width, bitmap.height, PHOTO_MAX_EDGE);
    const canvas = document.createElement("canvas");
    canvas.width = box.width;
    canvas.height = box.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas to draw the photo on");
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, box.width, box.height);
    const png = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, CLIPBOARD_TYPE),
    );
    if (!png) throw new Error("the photo made no PNG");
    return png;
  } finally {
    bitmap.close();
  }
}

/**
 * Puts the photo at `url` (its signed link) on the clipboard as a picture.
 * The write starts inside the press, holding a promise of the picture,
 * because Safari refuses one that starts after the download. Recorded as
 * `copied` under "Copy Image", with the step that failed when one does
 * (`UI_EVENTS`), and never the link.
 */
async function writeImage(url: string): Promise<void> {
  const target = PHOTOS_COPY.copyImage;
  let broke: "download" | "convert" | null = null;
  const picture = (async () => {
    let photo: Blob;
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      photo = await response.blob();
    } catch (error) {
      broke = "download";
      throw error;
    }
    try {
      return await toPng(photo);
    } catch (error) {
      broke = "convert";
      throw error;
    }
  })();
  // A clipboard that refuses at once never reads the picture, and a picture
  // that then fails would be an unhandled rejection.
  picture.catch(() => undefined);
  try {
    await navigator.clipboard.write([
      new ClipboardItem({ [CLIPBOARD_TYPE]: picture }),
    ]);
  } catch (error) {
    captureUiEvent("copied", { target, ok: false, why: broke ?? "refused" });
    throw error;
  }
  captureUiEvent("copied", { target, ok: true });
}

/**
 * Copy Image (#8634): puts one photo on the clipboard, ready to paste into
 * another app, and says so in a toast, or says it couldn't. A chat photo's
 * menu, an album photo's and the photo viewers all copy through here; the
 * phone's twin is `apps/mobile/frapp/ui/copy-image.ts`. Settles once the
 * toast is up, for a button that shows it is busy.
 */
export function copyImage(url: string): Promise<void> {
  return writeImage(url).then(
    () => toast({ line: PHOTOS_COPY.imageCopied }),
    () => toast({ line: PHOTOS_COPY.copyImageFailed }),
  );
}

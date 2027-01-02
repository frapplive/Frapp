import { contentTypeByExtension, isAllowedUploadMime } from "@repo/validation";

/**
 * Which chat attachments draw as an image, for both clients (#2874).
 *
 * An image attachment is shown inline and opens in the in-app viewer; every
 * other attachment is a file row that downloads. Both clients used to decide
 * this separately with `startsWith("image/")`, which also admitted types that
 * some supported platform can't draw: `image/tiff` and `image/heic` (imported
 * Discord media, which the `archive` kind accepts and live chat doesn't),
 * `image/avif` (archive-only too; Android decodes it only from Android 12,
 * and the app supports Android 7), and `image/svg+xml`, which no upload path
 * accepts but an older row could still carry. Those drew as a blank or broken
 * image, and now fall to a file row.
 *
 * This is a rendering choice, not the security boundary. The bucket gates the
 * declared type, never the bytes, so an attachment typed `image/png` may hold
 * anything. What keeps that harmless is that it is only ever drawn by an image
 * element, which never runs a response as a document, and that its signed URL
 * still forces a download everywhere else.
 * `spec/behavior/chat/README.md` § File and image uploads owns that rule.
 */
const VIEWABLE_IMAGE_EXTENSIONS: ReadonlyMap<string, string> = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/gif", "gif"],
  ["image/webp", "webp"],
  ["image/bmp", "bmp"],
]);

function baseType(contentType: string | null): string | null {
  if (!contentType) return null;
  return contentType.split(";")[0]!.trim().toLowerCase();
}

/**
 * True when an attachment's declared content type is a raster image both
 * clients can draw. A null type (the column is nullable) is a file row, and
 * so is a type with parameters this doesn't recognize the base of.
 */
export function isViewableImage(contentType: string | null): boolean {
  const base = baseType(contentType);
  return base !== null && VIEWABLE_IMAGE_EXTENSIONS.has(base);
}

/**
 * True when an attachment's declared content type is a video a client plays
 * (#3478; on web in the viewer, #8280): exactly what live chat accepts, the `video` upload kind,
 * read from `@repo/validation` so the two can't drift. An imported archive
 * also carries `avi` and `mkv`, which no browser and neither phone plays, so
 * those stay file rows.
 *
 * A rendering choice, as {@link isViewableImage} is, and under the same rule:
 * the type is the sender's word, so a client hands the URL only to a video
 * element, which never runs a response as a document, and says so when the
 * element can't decode what it was given (web's viewer, with its Download).
 */
export function isPlayableVideo(contentType: string | null): boolean {
  const base = baseType(contentType);
  return base !== null && isAllowedUploadMime("video", base);
}

/**
 * The file extension for a viewable image's declared type, or `null` for any
 * other type. Mobile gives the file it shares this extension rather than the
 * one in the sender's filename, which the API stores unvalidated: a file
 * handed to another app is typed by its extension, so the extension must
 * follow the type the viewer drew, not a name the sender chose.
 */
export function viewableImageExtension(
  contentType: string | null,
): string | null {
  const base = baseType(contentType);
  return (base !== null && VIEWABLE_IMAGE_EXTENSIONS.get(base)) || null;
}

/**
 * The same for a video a client plays ({@link isPlayableVideo}): the phone
 * names the video it shares or saves by it.
 */
export function playableVideoExtension(
  contentType: string | null,
): string | null {
  const base = baseType(contentType);
  const found = Object.entries(contentTypeByExtension("video")).find(
    ([, mime]) => mime === base,
  );
  return found ? found[0] : null;
}

/** One of a message's photos, as the phone's viewer and its Save read it. */
export interface ViewerImage {
  id: string;
  filename: string;
  contentType: string | null;
  url: string;
  /**
   * The timeline's preview copy, already on disk from the thread, drawn
   * while the original loads so the viewer opens on the photo, not a blank.
   */
  previewUrl: string | null;
}

/** The fields of an attachment row {@link viewerImages} reads. */
interface AttachmentRow {
  id: string;
  filename: string;
  content_type: string | null;
  download_url: string;
  preview_url?: string | null;
}

/**
 * A message's images, in order: the attachments {@link isViewableImage}
 * accepts. The phone's viewer pages through them, and Save to Photos and the
 * message menu's Save or Download row (#7567) save them, so the three agree
 * on what counts as a message's photos.
 */
export function viewerImages(
  attachments: readonly AttachmentRow[],
): ViewerImage[] {
  return attachments
    .filter((attachment) => isViewableImage(attachment.content_type))
    .map((attachment) => ({
      id: attachment.id,
      filename: attachment.filename,
      contentType: attachment.content_type,
      url: attachment.download_url,
      previewUrl: attachment.preview_url ?? null,
    }));
}

/**
 * The photo a message's Copy Image copies (#8634). The clipboard holds one
 * picture, so it is the photo the menu was opened on. `pressedId` is
 * whichever of the message's files was pressed: a video or a document has no
 * picture to copy, even beside a photo. Opened on no file (the message's
 * words, its "..."), it is the message's only photo, and with several there
 * is no one photo to mean, so the row isn't offered.
 */
export function photoToCopy(
  photos: readonly ViewerImage[],
  pressedId: string | null,
): ViewerImage | null {
  if (pressedId === null) return photos.length === 1 ? photos[0]! : null;
  return photos.find((photo) => photo.id === pressedId) ?? null;
}

/** The types that may be see-through, which a JPEG would fill in black. */
const SEE_THROUGH_TYPES = new Set(["image/png", "image/webp", "image/gif"]);

/** Whether a picture of this type may be see-through, so it stays a PNG. */
export function maybeSeeThrough(contentType: string | null): boolean {
  return SEE_THROUGH_TYPES.has(baseType(contentType) ?? "");
}

/** How many photos and files one message carries: `@repo/validation`'s. */
export { CHAT_FILE_LIMIT } from "@repo/validation";

/**
 * The least change in an upload's progress worth drawing again: the ring
 * over a photo waiting in the composer (#8179) moves in steps a member
 * can't tell from smooth, and a fast connection reports many a second.
 */
const UPLOAD_PROGRESS_STEP = 0.04;

/**
 * The share of an upload to draw next, from what was last drawn (`shown`)
 * and what the upload reports sent, or null when it isn't worth a render.
 * Both apps' composers feed their rings through it; the end always draws, and
 * so does a fall, which is an upload that started over.
 */
export function nextUploadProgress(shown: number, sent: number): number | null {
  const now = Math.min(1, Math.max(0, sent));
  return Math.abs(now - shown) < UPLOAD_PROGRESS_STEP && now < 1 ? null : now;
}

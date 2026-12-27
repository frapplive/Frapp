import { AVATAR_MAX_EDGE } from "@repo/validation";

/** An image ready to PUT: the bytes, its name and the type to declare. */
export interface PreparedImage {
  body: Blob;
  filename: string;
  contentType: string;
}

/**
 * Below this many bytes, an image already within {@link AVATAR_MAX_EDGE} is
 * uploaded as it is: re-encoding a small PNG logo would only cost it quality.
 */
const KEEP_AS_IS_BYTES = 256 * 1024;

/** JPEG quality for a downscaled photo: no visible loss at 512px. */
const QUALITY = 0.85;

/**
 * Shrink a profile photo or chapter logo to {@link AVATAR_MAX_EDGE} on its
 * longest side before it is uploaded (#2912).
 *
 * The stored object is what every avatar and crest downloads, at 24-112px, so a
 * 4 MB phone photo stored as picked made a 25-member directory cost 100 MB.
 *
 * - A GIF is always re-encoded, which keeps its first frame: an animated avatar
 *   was unbounded in bytes, and no surface animates one.
 * - `keepAlpha` (logos) encodes PNG, which keeps transparency. Never WebP, a
 *   picked one included: the pages the API prints carry the logo, and they take
 *   only PNG and JPEG. A
 *   photo encodes JPEG over white, the smallest for a photograph; every
 *   surface draws it in a filled circle.
 * - The original is kept when it is already within the bound and small, or
 *   when the re-encode would not be smaller.
 * - A file the browser can't decode is uploaded as it is, so a downscale that
 *   fails never blocks an upload the type gate already accepted.
 * - A photo for an Ask question (#8327) passes `maxEdge: PHOTO_MAX_EDGE`,
 *   the phone's bound for photos, so the words in it stay legible.
 */
export async function downscaleImage(
  image: PreparedImage,
  {
    keepAlpha,
    maxEdge = AVATAR_MAX_EDGE,
  }: {
    keepAlpha: boolean;
    /** The longest edge kept: an avatar's by default, a photo's for Ask. */
    maxEdge?: number;
  },
): Promise<PreparedImage> {
  let bitmap: ImageBitmap;
  try {
    // Explicit, as in `chat/photo-preview.ts`: the bound applies upright.
    bitmap = await createImageBitmap(image.body, {
      imageOrientation: "from-image",
    });
  } catch {
    return image;
  }
  try {
    const edge = Math.max(bitmap.width, bitmap.height);
    const keepable =
      image.contentType !== "image/gif" &&
      !(keepAlpha && image.contentType === "image/webp");
    if (edge <= maxEdge && keepable && image.body.size <= KEEP_AS_IS_BYTES) {
      return image;
    }
    const scale = Math.min(1, maxEdge / edge);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return image;
    if (!keepAlpha) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, width, height);

    const type = keepAlpha ? "image/png" : "image/jpeg";
    const blob = await toBlob(canvas, type);
    if (!blob || blob.type !== type) return image;
    // Never trade a small original for a larger re-encode.
    if (blob.size >= image.body.size && keepable) {
      return image;
    }
    return {
      body: blob,
      filename: withExtension(image.filename, extensionFor(blob.type)),
      contentType: blob.type,
    };
  } finally {
    bitmap.close();
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, QUALITY);
  });
}

function extensionFor(type: string): string {
  if (type === "image/png") return "png";
  return "jpg";
}

/** `name` with its extension swapped for `extension`, or added when it has none. */
export function withExtension(name: string, extension: string): string {
  const base = name.replace(/\.[^./]*$/, "");
  return `${base.length > 0 ? base : "image"}.${extension}`;
}

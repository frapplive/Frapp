/**
 * Image types read from their bytes, not from what a sender claims: a link
 * preview's image (`page-preview.ts`) and a photo attached to an Ask question
 * (`AskPhotosService`).
 */

/** The image types every client draws, by their first bytes. */
export type PreviewImageType =
  'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';

/**
 * The type the bytes are, read from their signature rather than the
 * server's `Content-Type`, or null when they are none of the four. An SVG or
 * anything else a site claims is an image is never stored.
 */
export function sniffImageType(bytes: Uint8Array): PreviewImageType | null {
  const at = (offset: number, ...values: number[]) =>
    values.every((value, index) => bytes[offset + index] === value);
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return 'image/png';
  }
  if (at(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  // RIFF....WEBP
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) {
    return 'image/webp';
  }
  return null;
}

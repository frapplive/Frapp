import { crc32 } from 'node:zlib';
import {
  EXIF_HEADER,
  exifPayload,
  minimalTiff,
  readExif,
  type CaptureDate,
} from '@repo/validation';

/**
 * Strip location and device metadata from an uploaded photo, losslessly
 * (#6470).
 *
 * A phone photo carries EXIF: the GPS position it was taken at, the device's
 * make, model and serial, the capture time, and often an XMP or IPTC copy of
 * the same. A member who sends one to a channel should not be telling the
 * whole channel where they live. Phones re-encode most photos before upload,
 * which drops all of it, but an older build sent a small JPEG as picked, a
 * browser sends a small one as picked, and nothing stops a client sending
 * whatever it likes. So the server removes it from what was stored, keeping
 * only the orientation and the capture time (below).
 *
 * ## Lossless, by rewriting the container, never the pixels
 *
 * Nothing here decodes an image. Each format is a sequence of tagged blocks,
 * and metadata lives in blocks of its own, so dropping those blocks and
 * copying the rest byte for byte removes the metadata without touching a
 * pixel: no quality loss, no colour shift, an animated WebP or a PNG's
 * transparency kept, and no native image library in the API image.
 *
 * ## Orientation and the capture time are the tags kept
 *
 * A phone stores a portrait photo as landscape pixels plus an EXIF
 * orientation tag, and every viewer rotates it on display. Dropping that tag
 * would turn half of all phone photos on their side. The time the photo was
 * taken (`DateTimeOriginal`, with its offset and fraction of a second) is
 * what a photo library files a saved photo under (#7567). So when the
 * original records either, a minimal EXIF block holding only those goes back
 * in its place (`minimalTiff` in `@repo/validation`). Neither places or
 * identifies anyone; each part is written only in EXIF's own shape, so no
 * free-form text rides along.
 *
 * ## What is kept and what goes
 *
 * - **JPEG**: keeps JFIF (APP0), the ICC colour profile (APP2 `ICC_PROFILE`),
 *   Adobe's colour-transform marker (APP14, needed to decode CMYK) and every
 *   non-APP segment. Drops every other APP segment (EXIF and XMP in APP1, the
 *   multi-picture index in APP2, IPTC in APP13, vendor blocks), comments, and
 *   anything after the image's end marker, which is where phones append depth
 *   maps, gain maps and the second images the multi-picture index points to,
 *   each with EXIF of its own.
 * - **PNG**: drops `eXIf`, the text chunks (`tEXt`, `zTXt`, `iTXt`, which carry
 *   XMP and free-form notes) and `tIME`, and anything after `IEND`.
 * - **WebP**: drops the `EXIF` and `XMP ` chunks and clears their flags in the
 *   extended header. A simple (non-extended) WebP has nowhere to put either.
 * - **GIF** and everything else are returned as not recognized. GIF has no EXIF;
 *   phones never write location into one.
 *
 * ## Only a photo that says something is rewritten
 *
 * `changed` is true only when something removed could place or identify the
 * member: an EXIF block holding a GPS position, the device's make, model or a
 * serial (`IDENTIFYING_EXIF_TAGS`), or free-form metadata (XMP, IPTC, comments,
 * PNG text) and anything appended after the image. A JPEG an iPhone encoded
 * itself carries a small EXIF block of colour space and pixel size; that is
 * left as stored, so the caller writes nothing back for a photo a current
 * phone build already re-encoded.
 *
 * Anything that does not parse cleanly is returned as not recognized, never
 * half-rewritten: a truncated or malformed file is left exactly as stored.
 */

/** The formats this can rewrite. */
export type StrippableImageFormat = 'jpeg' | 'png' | 'webp';

/** The content type an image of each format is stored under. */
export const STRIPPABLE_IMAGE_CONTENT_TYPE: Record<
  StrippableImageFormat,
  string
> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export interface StrippedImage {
  format: StrippableImageFormat;
  /** The rewritten file; the input itself when nothing needed removing. */
  bytes: Uint8Array;
  /** Whether `bytes` differs from the input, i.e. whether it needs storing. */
  changed: boolean;
}

/**
 * The image with its metadata removed, or `null` when the bytes are not a
 * JPEG, PNG or WebP this can parse (the caller leaves those as they are).
 * Running it on its own output changes nothing.
 */
export function stripImageMetadata(bytes: Uint8Array): StrippedImage | null {
  try {
    if (isJpeg(bytes)) return finish('jpeg', bytes, stripJpeg(bytes));
    if (isPng(bytes)) return finish('png', bytes, stripPng(bytes));
    if (isWebp(bytes)) return finish('webp', bytes, stripWebp(bytes));
  } catch (error) {
    // Only the bounds checks throw, on a file that is not what its header
    // claims. Leave it alone rather than store half of it.
    if (error instanceof MalformedImageError) return null;
    throw error;
  }
  return null;
}

/**
 * What a format's stripper found: the rewritten file, and whether anything it
 * removed could identify the member (see {@link identifies}). A file whose
 * only metadata is harmless, such as the colour space and pixel size an
 * iPhone's own JPEG encoder writes, is left exactly as stored, so a photo a
 * current phone build re-encoded is never written back.
 */
interface Rewrite {
  bytes: Uint8Array;
  identifying: boolean;
}

function finish(
  format: StrippableImageFormat,
  input: Uint8Array,
  output: Rewrite | null,
): StrippedImage | null {
  if (output === null) return null;
  const changed =
    output.identifying && !Buffer.from(input).equals(output.bytes);
  return { format, bytes: changed ? output.bytes : input, changed };
}

class MalformedImageError extends Error {}

function need(condition: boolean): void {
  if (!condition) throw new MalformedImageError();
}

function concat(parts: Uint8Array[]): Uint8Array {
  return new Uint8Array(Buffer.concat(parts));
}

function ascii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (offset + text.length > bytes.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}

function u16be(bytes: Uint8Array, offset: number): number {
  need(offset + 2 <= bytes.length);
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u32be(bytes: Uint8Array, offset: number): number {
  need(offset + 4 <= bytes.length);
  return (
    ((bytes[offset] << 24) >>> 0) +
    ((bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3])
  );
}

function u32le(bytes: Uint8Array, offset: number): number {
  need(offset + 4 <= bytes.length);
  return (
    ((bytes[offset + 3] << 24) >>> 0) +
    ((bytes[offset + 2] << 16) | (bytes[offset + 1] << 8) | bytes[offset])
  );
}

// ── EXIF ──────────────────────────────────────────────────────────────────

// The reader and the minimal block's writer are shared with the phone, which
// writes the same block into the JPEG it re-encodes (`@repo/validation`'s
// `photo-exif.ts`, #7567).

/** The block that goes back in, or `null` when there is nothing to keep. */
function keptTiff(
  orientation: number,
  taken: CaptureDate | null,
): Uint8Array | null {
  return orientation !== 1 || taken ? minimalTiff(orientation, taken) : null;
}

// ── JPEG ──────────────────────────────────────────────────────────────────

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

const SOS = 0xda;
const EOI = 0xd9;
const APP0 = 0xe0;
const APP1 = 0xe1;
const APP2 = 0xe2;
const APP14 = 0xee;
const COM = 0xfe;

function isApp(marker: number): boolean {
  return marker >= 0xe0 && marker <= 0xef;
}

/** Whether an APP segment (payload after the length) is one the image needs. */
function keepAppSegment(marker: number, payload: Uint8Array): boolean {
  if (marker === APP0) {
    return ascii(payload, 0, 'JFIF\0') || ascii(payload, 0, 'JFXX\0');
  }
  if (marker === APP2) return ascii(payload, 0, 'ICC_PROFILE\0');
  if (marker === APP14) return ascii(payload, 0, 'Adobe');
  return false;
}

function stripJpeg(bytes: Uint8Array): Rewrite | null {
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let orientation = 1;
  let taken: CaptureDate | null = null;
  let identifying = false;
  let afterJfif = 1; // index in `kept` the orientation block goes before
  let i = 2;

  // Header segments, up to the first scan.
  for (;;) {
    need(i + 1 < bytes.length && bytes[i] === 0xff);
    // Any number of 0xFF fill bytes may precede a marker.
    while (i + 1 < bytes.length && bytes[i + 1] === 0xff) i++;
    need(i + 1 < bytes.length);
    const marker = bytes[i + 1];
    // A file that ends before its first scan has no image to keep.
    need(marker !== EOI);
    const length = u16be(bytes, i + 2);
    need(length >= 2 && i + 2 + length <= bytes.length);
    const end = i + 2 + length;
    const payload = bytes.subarray(i + 4, end);

    if (marker === SOS) break;
    if (isApp(marker) || marker === COM) {
      if (isApp(marker) && keepAppSegment(marker, payload)) {
        kept.push(bytes.subarray(i, end));
        if (marker === APP0) afterJfif = kept.length;
      } else if (marker === APP1 && ascii(payload, 0, EXIF_HEADER)) {
        const exif = readExif(payload.subarray(EXIF_HEADER.length));
        orientation = exif.orientation;
        taken = exif.taken;
        identifying ||= exif.identifies;
      } else {
        // XMP, IPTC, the multi-picture index, a vendor block or a comment:
        // free-form, so assume it says something.
        identifying = true;
      }
    } else {
      kept.push(bytes.subarray(i, end));
    }
    i = end;
  }

  // The scans: entropy-coded data, with marker segments between scans of a
  // progressive JPEG. Copied as they are, minus any APP or comment segment
  // between them, up to and including the end-of-image marker.
  let copyFrom = i;
  let j = i;
  let closed = false;
  while (j + 1 < bytes.length) {
    if (bytes[j] !== 0xff) {
      // Native search: a photo is megabytes of entropy-coded data.
      const next = bytes.indexOf(0xff, j);
      if (next < 0) break;
      j = next;
      continue;
    }
    const marker = bytes[j + 1];
    // Stuffed 0xFF00, restart markers and fill bytes are part of the data.
    if (
      marker === 0x00 ||
      (marker >= 0xd0 && marker <= 0xd7) ||
      marker === 0xff
    ) {
      j += marker === 0xff ? 1 : 2;
      continue;
    }
    if (marker === EOI) {
      kept.push(bytes.subarray(copyFrom, j + 2));
      // What a phone appends after the image (a depth map, a gain map, the
      // pictures the multi-picture index points to) carries EXIF of its own.
      if (j + 2 < bytes.length) identifying = true;
      closed = true;
      break;
    }
    const length = u16be(bytes, j + 2);
    need(length >= 2 && j + 2 + length <= bytes.length);
    if (isApp(marker) || marker === COM) {
      kept.push(bytes.subarray(copyFrom, j));
      copyFrom = j + 2 + length;
      identifying = true;
    }
    j += 2 + length;
  }
  // No end marker: a truncated upload. Leave it as stored.
  if (!closed) return null;

  if (keptTiff(orientation, taken)) {
    const payload = exifPayload(orientation, taken);
    const segment = new Uint8Array(4 + payload.length);
    segment[0] = 0xff;
    segment[1] = APP1;
    segment[2] = ((payload.length + 2) >> 8) & 0xff;
    segment[3] = (payload.length + 2) & 0xff;
    segment.set(payload, 4);
    kept.splice(afterJfif, 0, segment);
  }
  return { bytes: concat(kept), identifying };
}

// ── PNG ───────────────────────────────────────────────────────────────────

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_DROPPED = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);
/** Free-form text, which can hold XMP with a GPS position. */
const PNG_TEXT = new Set(['tEXt', 'zTXt', 'iTXt']);

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 && PNG_SIGNATURE.every((value, i) => bytes[i] === value)
  );
}

function chunkType(bytes: Uint8Array, offset: number): string {
  need(offset + 4 <= bytes.length);
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function stripPng(bytes: Uint8Array): Rewrite | null {
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let orientation = 1;
  let taken: CaptureDate | null = null;
  let identifying = false;
  let afterHeader = 1;
  let i = 8;
  for (;;) {
    const length = u32be(bytes, i);
    const type = chunkType(bytes, i + 4);
    const end = i + 12 + length;
    need(end <= bytes.length);
    if (type === 'eXIf') {
      const data = bytes.subarray(i + 8, i + 8 + length);
      const exif = readExif(
        ascii(data, 0, EXIF_HEADER) ? data.subarray(EXIF_HEADER.length) : data,
      );
      orientation = exif.orientation;
      taken = exif.taken;
      identifying ||= exif.identifies;
    }
    if (PNG_TEXT.has(type)) identifying = true;
    if (!PNG_DROPPED.has(type)) {
      kept.push(bytes.subarray(i, end));
      if (type === 'IHDR') afterHeader = kept.length;
    }
    i = end;
    // Anything after the end chunk is not part of the image.
    if (type === 'IEND') {
      if (i < bytes.length) identifying = true;
      break;
    }
  }

  const data = keptTiff(orientation, taken);
  if (data) {
    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length);
    chunk.set(
      Uint8Array.from('eXIf', (c) => c.charCodeAt(0)),
      4,
    );
    chunk.set(data, 8);
    view.setUint32(8 + data.length, crc32(chunk.subarray(4, 8 + data.length)));
    kept.splice(afterHeader, 0, chunk);
  }
  return { bytes: concat(kept), identifying };
}

// ── WebP ──────────────────────────────────────────────────────────────────

const VP8X_EXIF_FLAG = 0x08;
const VP8X_XMP_FLAG = 0x04;

function isWebp(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 && ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')
  );
}

function stripWebp(bytes: Uint8Array): Rewrite | null {
  const riffEnd = 8 + u32le(bytes, 4);
  need(riffEnd <= bytes.length);
  const chunks: Uint8Array[] = [];
  let orientation = 1;
  let taken: CaptureDate | null = null;
  // Bytes past the container are not part of the image.
  let identifying = riffEnd < bytes.length;
  let extended: Uint8Array | null = null;
  let i = 12;
  while (i < riffEnd) {
    const type = chunkType(bytes, i);
    const size = u32le(bytes, i + 4);
    const end = i + 8 + size + (size % 2);
    need(end <= riffEnd);
    if (type === 'EXIF') {
      const data = bytes.subarray(i + 8, i + 8 + size);
      const exif = readExif(
        ascii(data, 0, EXIF_HEADER) ? data.subarray(EXIF_HEADER.length) : data,
      );
      orientation = exif.orientation;
      taken = exif.taken;
      identifying ||= exif.identifies;
    } else if (type === 'XMP ') {
      identifying = true;
    } else {
      const chunk = bytes.subarray(i, end);
      if (type === 'VP8X') {
        need(size >= 1);
        // Copied, so clearing its flags below leaves the input untouched.
        extended = chunk.slice();
        chunks.push(extended);
      } else {
        chunks.push(chunk);
      }
    }
    i = end;
  }
  // Only the extended format may carry metadata. A simple file that does
  // anyway loses it all, because it has no flag to say an orientation is there.
  if (extended) extended[8] &= ~(VP8X_EXIF_FLAG | VP8X_XMP_FLAG);
  const data = extended ? keptTiff(orientation, taken) : null;
  if (extended && data) {
    const chunk = new Uint8Array(8 + data.length);
    chunk.set(
      Uint8Array.from('EXIF', (c) => c.charCodeAt(0)),
      0,
    );
    new DataView(chunk.buffer).setUint32(4, data.length, true);
    chunk.set(data, 8);
    // EXIF goes after the image data, as the container spec orders it.
    chunks.push(chunk);
    extended[8] |= VP8X_EXIF_FLAG;
  }

  const body = concat(chunks);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, 4 + body.length, true);
  return { bytes: concat([header, body]), identifying };
}

/**
 * `bytes` with photo metadata removed when they are a photo this can rewrite,
 * otherwise `bytes` unchanged. For bytes the API stores itself (a Google Drive
 * copy), where there is no upload claim to strip at. The format never changes,
 * so the caller's content type still holds.
 */
export function withoutPhotoMetadata(bytes: Uint8Array): Uint8Array {
  return stripImageMetadata(bytes)?.bytes ?? bytes;
}

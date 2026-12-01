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
 * whatever it likes. So the server removes it from what was stored.
 *
 * ## Lossless, by rewriting the container, never the pixels
 *
 * Nothing here decodes an image. Each format is a sequence of tagged blocks,
 * and metadata lives in blocks of its own, so dropping those blocks and
 * copying the rest byte for byte removes the metadata without touching a
 * pixel: no quality loss, no colour shift, an animated WebP or a PNG's
 * transparency kept, and no native image library in the API image.
 *
 * ## Orientation is the one tag kept
 *
 * A phone stores a portrait photo as landscape pixels plus an EXIF
 * orientation tag, and every viewer rotates it on display. Dropping that tag
 * would turn half of all phone photos on their side, so when the original says
 * anything other than "upright", a minimal EXIF block holding only the
 * orientation goes back in its place. It identifies nothing.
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

function finish(
  format: StrippableImageFormat,
  input: Uint8Array,
  output: Uint8Array | null,
): StrippedImage | null {
  if (output === null) return null;
  const changed = !sameBytes(input, output);
  return { format, bytes: changed ? output : input, changed };
}

class MalformedImageError extends Error {}

function need(condition: boolean): void {
  if (!condition) throw new MalformedImageError();
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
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

// ── EXIF orientation ──────────────────────────────────────────────────────

const ORIENTATION_TAG = 0x0112;
const EXIF_HEADER = 'Exif\0\0';

/**
 * The orientation (1-8) a TIFF/EXIF block records, or 1 (upright) when it
 * records none or cannot be read. `tiff` starts at the byte-order mark.
 */
function readOrientation(tiff: Uint8Array): number {
  if (tiff.length < 8) return 1;
  const little = ascii(tiff, 0, 'II');
  if (!little && !ascii(tiff, 0, 'MM')) return 1;
  const u16 = (o: number): number | null =>
    o + 2 <= tiff.length
      ? little
        ? tiff[o] | (tiff[o + 1] << 8)
        : (tiff[o] << 8) | tiff[o + 1]
      : null;
  const u32 = (o: number): number | null =>
    o + 4 <= tiff.length ? (little ? u32le(tiff, o) : u32be(tiff, o)) : null;
  const ifd = u32(4);
  if (ifd === null) return 1;
  const count = u16(ifd);
  if (count === null) return 1;
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return 1;
    if (u16(entry) !== ORIENTATION_TAG) continue;
    // SHORT, one value, stored in the first two bytes of the value field.
    const value = u16(entry + 8);
    return value !== null && value >= 1 && value <= 8 ? value : 1;
  }
  return 1;
}

/** A TIFF block holding the orientation and nothing else: 26 bytes. */
function minimalTiff(orientation: number): Uint8Array {
  return Uint8Array.from([
    // Big-endian header, first IFD at offset 8.
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08,
    // One entry: Orientation, SHORT, count 1, the value.
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00,
    // No next IFD.
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
}

function exifPayload(orientation: number): Uint8Array {
  return concat([
    Uint8Array.from(EXIF_HEADER, (c) => c.charCodeAt(0)),
    minimalTiff(orientation),
  ]);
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

function stripJpeg(bytes: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [bytes.subarray(0, 2)];
  let orientation = 1;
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
      if (marker === APP1 && ascii(payload, 0, EXIF_HEADER)) {
        orientation = readOrientation(payload.subarray(EXIF_HEADER.length));
      }
      if (isApp(marker) && keepAppSegment(marker, payload)) {
        kept.push(bytes.subarray(i, end));
        if (marker === APP0) afterJfif = kept.length;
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
      j++;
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
      closed = true;
      break;
    }
    const length = u16be(bytes, j + 2);
    need(length >= 2 && j + 2 + length <= bytes.length);
    if (isApp(marker) || marker === COM) {
      kept.push(bytes.subarray(copyFrom, j));
      copyFrom = j + 2 + length;
    }
    j += 2 + length;
  }
  // No end marker: a truncated upload. Leave it as stored.
  if (!closed) return null;

  if (orientation !== 1) {
    const payload = exifPayload(orientation);
    const segment = new Uint8Array(4 + payload.length);
    segment[0] = 0xff;
    segment[1] = APP1;
    segment[2] = ((payload.length + 2) >> 8) & 0xff;
    segment[3] = (payload.length + 2) & 0xff;
    segment.set(payload, 4);
    kept.splice(afterJfif, 0, segment);
  }
  return concat(kept);
}

// ── PNG ───────────────────────────────────────────────────────────────────

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_DROPPED = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME']);

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 && PNG_SIGNATURE.every((value, i) => bytes[i] === value)
  );
}

function chunkType(bytes: Uint8Array, offset: number): string {
  need(offset + 4 <= bytes.length);
  return String.fromCharCode(...bytes.subarray(offset, offset + 4));
}

function stripPng(bytes: Uint8Array): Uint8Array | null {
  const kept: Uint8Array[] = [bytes.subarray(0, 8)];
  let orientation = 1;
  let afterHeader = 1;
  let i = 8;
  for (;;) {
    const length = u32be(bytes, i);
    const type = chunkType(bytes, i + 4);
    const end = i + 12 + length;
    need(end <= bytes.length);
    if (type === 'eXIf') {
      const data = bytes.subarray(i + 8, i + 8 + length);
      orientation = readOrientation(
        ascii(data, 0, EXIF_HEADER) ? data.subarray(EXIF_HEADER.length) : data,
      );
    }
    if (!PNG_DROPPED.has(type)) {
      kept.push(bytes.subarray(i, end));
      if (type === 'IHDR') afterHeader = kept.length;
    }
    i = end;
    // Anything after the end chunk is not part of the image.
    if (type === 'IEND') break;
  }

  if (orientation !== 1) {
    const data = minimalTiff(orientation);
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
  return concat(kept);
}

let crcTable: Uint32Array | null = null;

function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ── WebP ──────────────────────────────────────────────────────────────────

const VP8X_EXIF_FLAG = 0x08;
const VP8X_XMP_FLAG = 0x04;

function isWebp(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 && ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')
  );
}

function stripWebp(bytes: Uint8Array): Uint8Array | null {
  const riffEnd = 8 + u32le(bytes, 4);
  need(riffEnd <= bytes.length);
  const chunks: Uint8Array[] = [];
  let orientation = 1;
  let extended: Uint8Array | null = null;
  let i = 12;
  while (i < riffEnd) {
    const type = chunkType(bytes, i);
    const size = u32le(bytes, i + 4);
    const end = i + 8 + size + (size % 2);
    need(end <= riffEnd);
    if (type === 'EXIF') {
      const data = bytes.subarray(i + 8, i + 8 + size);
      orientation = readOrientation(
        ascii(data, 0, EXIF_HEADER) ? data.subarray(EXIF_HEADER.length) : data,
      );
    } else if (type !== 'XMP ') {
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
  // Only the extended format can carry metadata, so a simple WebP is done.
  if (!extended) return bytes.subarray(0, riffEnd);

  extended[8] = extended[8] & ~(VP8X_EXIF_FLAG | VP8X_XMP_FLAG);
  if (orientation !== 1) {
    const data = minimalTiff(orientation);
    const chunk = new Uint8Array(8 + data.length);
    chunk.set(
      Uint8Array.from('EXIF', (c) => c.charCodeAt(0)),
      0,
    );
    new DataView(chunk.buffer).setUint32(4, data.length, true);
    chunk.set(data, 8);
    // EXIF goes after the image data, as the container spec orders it.
    chunks.push(chunk);
    extended[8] = extended[8] | VP8X_EXIF_FLAG;
  }

  const body = concat(chunks);
  const header = new Uint8Array(12);
  header.set(bytes.subarray(0, 12));
  new DataView(header.buffer).setUint32(4, 4 + body.length, true);
  return concat([header, body]);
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

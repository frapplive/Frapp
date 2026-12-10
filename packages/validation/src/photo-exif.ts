/**
 * The small piece of EXIF a member's photo keeps, read and written the same
 * way by the API and the phone (#7567).
 *
 * The API strips a photo's metadata when it is uploaded (#6470,
 * `apps/api/src/domain/utils/image-metadata.ts`): the GPS position, the
 * device's make, model and serial, XMP and IPTC. Two things go back in a
 * minimal block of its own: the orientation, without which half of all phone
 * photos would lie on their side, and the time the photo was taken
 * (`DateTimeOriginal`, with its UTC offset and fraction of a second where the
 * camera wrote them), which Apple Photos, Google Photos and Windows read as
 * the photo's date when a member saves it. A capture time places nobody, and
 * the member who saves the photo gets it filed under the day it was taken
 * rather than the day it was saved.
 *
 * The phone re-encodes a photo before it uploads it, which drops all of its
 * EXIF, so it writes the same minimal block back into the re-encoded JPEG
 * from what the camera or picker reported; and when a member saves a photo
 * that carries no date (one sent before this), it writes the message's sent
 * time, so the photo is filed near the day it was shared.
 *
 * Nothing here decodes pixels, and nothing here uses Node's `Buffer`: it runs
 * in React Native as well as the API.
 *
 * `spec/architecture/README.md` § Photo metadata owns which tags are kept.
 */

/** When a photo was taken, as EXIF records it. */
export interface CaptureDate {
  /** `YYYY:MM:DD HH:MM:SS`, the camera's own wall-clock time. */
  dateTime: string;
  /** `+HH:MM` or `-HH:MM`: the wall clock's offset from UTC, where known. */
  offset?: string | null;
  /** The fraction of a second's digits, where known (`"123"`). */
  subSec?: string | null;
}

/** What a TIFF/EXIF block says, as far as a member's photo is concerned. */
export interface ExifSummary {
  /** 1-8; 1 (upright) when none is recorded or it can't be read. */
  orientation: number;
  /** When the photo was taken, or `null` when it records no valid time. */
  taken: CaptureDate | null;
  /**
   * Whether it holds a tag that places or identifies the member, their
   * device or the photo ({@link IDENTIFYING_EXIF_TAGS}), or can't be read.
   */
  identifies: boolean;
}

export const EXIF_HEADER = "Exif\0\0";

const ORIENTATION_TAG = 0x0112;
const EXIF_IFD_POINTER = 0x8769;
const DATE_TIME_ORIGINAL = 0x9003;
const OFFSET_TIME_ORIGINAL = 0x9011;
const SUB_SEC_TIME_ORIGINAL = 0x9291;
const ASCII = 2;
const SHORT = 3;
const LONG = 4;

/**
 * EXIF tags that place or identify the member, their device or the photo
 * itself: the GPS block, the device's make and model, serial numbers, owner
 * and artist names, the maker's private notes, and a unique image id. A block
 * holding none of them (colour space, pixel size, orientation, exposure, the
 * capture time) says nothing about who took the photo or where.
 */
export const IDENTIFYING_EXIF_TAGS: ReadonlySet<number> = new Set([
  0x8825, // GPSInfo
  0x010f, // Make
  0x0110, // Model
  0x013b, // Artist
  0x9c9d, // XPAuthor
  0xc62f, // CameraSerialNumber
  0x927c, // MakerNote
  0xa420, // ImageUniqueID
  0xa430, // CameraOwnerName
  0xa431, // BodySerialNumber
  0xa435, // LensSerialNumber
]);

const DATE_TIME_PATTERN = /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/;
const OFFSET_PATTERN = /^[+-]\d{2}:\d{2}$/;
const SUB_SEC_PATTERN = /^\d{1,9}$/;

/**
 * Whether a capture date is one this writes back: each part in EXIF's own
 * shape, so nothing free-form a camera or a sender wrote ever rides along.
 */
export function isCaptureDate(taken: CaptureDate): boolean {
  if (!DATE_TIME_PATTERN.test(taken.dateTime)) return false;
  // Some cameras write zeros or blanks for "unknown", and a field out of its
  // range would roll over into some other real day.
  const [y, mo, d, h, mi, se] = taken.dateTime.split(/[: ]/).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  if (y < 1 || mo < 1 || mo > 12 || d < 1 || d > daysIn(y, mo)) return false;
  if (h > 23 || mi > 59 || se > 59) return false;
  if (taken.offset != null && !OFFSET_PATTERN.test(taken.offset)) return false;
  if (taken.subSec != null && !SUB_SEC_PATTERN.test(taken.subSec)) return false;
  return true;
}

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * The orientation and capture time a TIFF/EXIF block records, and whether it
 * identifies anything. `tiff` starts at the byte-order mark. IFD0 and the
 * EXIF sub-IFD are read; a block that can't be read counts as identifying,
 * so the API drops it.
 */
export function readExif(tiff: Uint8Array): ExifSummary {
  const unreadable = { orientation: 1, taken: null, identifies: true };
  if (tiff.length < 8) return unreadable;
  const little = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!little && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return unreadable;
  const u16 = (o: number): number | null =>
    o >= 0 && o + 2 <= tiff.length
      ? little
        ? tiff[o]! | (tiff[o + 1]! << 8)
        : (tiff[o]! << 8) | tiff[o + 1]!
      : null;
  const u32 = (o: number): number | null => {
    if (o < 0 || o + 4 > tiff.length) return null;
    const [a, b, c, d] = little
      ? [tiff[o + 3]!, tiff[o + 2]!, tiff[o + 1]!, tiff[o]!]
      : [tiff[o]!, tiff[o + 1]!, tiff[o + 2]!, tiff[o + 3]!];
    return ((a << 24) >>> 0) + ((b << 16) | (c << 8) | d);
  };
  /** An ASCII value, up to its first NUL; `null` when it can't be read. */
  const ascii = (entry: number): string | null => {
    if (u16(entry + 2) !== ASCII) return null;
    const count = u32(entry + 4);
    if (count === null || count === 0 || count > 64) return null;
    const at = count <= 4 ? entry + 8 : u32(entry + 8);
    if (at === null || at + count > tiff.length) return null;
    let text = "";
    for (let i = 0; i < count; i++) {
      const code = tiff[at + i]!;
      if (code === 0) break;
      text += String.fromCharCode(code);
    }
    return text;
  };

  let orientation = 1;
  let identifies = false;
  let dateTime: string | null = null;
  let offset: string | null = null;
  let subSec: string | null = null;
  const readIfd = (
    ifd: number | null,
    top: boolean,
    depth: number,
  ): boolean => {
    if (ifd === null || depth > 1) return false;
    const count = u16(ifd);
    if (count === null) return false;
    for (let i = 0; i < count; i++) {
      const entry = ifd + 2 + i * 12;
      const tag = u16(entry);
      if (tag === null || entry + 12 > tiff.length) return false;
      if (IDENTIFYING_EXIF_TAGS.has(tag)) identifies = true;
      if (top && tag === ORIENTATION_TAG) {
        // SHORT, one value, stored in the first two bytes of the value field.
        const value = u16(entry + 8);
        if (value !== null && value >= 1 && value <= 8) orientation = value;
      }
      if (!top && tag === DATE_TIME_ORIGINAL) dateTime = ascii(entry);
      if (!top && tag === OFFSET_TIME_ORIGINAL) offset = ascii(entry);
      if (!top && tag === SUB_SEC_TIME_ORIGINAL)
        subSec = ascii(entry)?.trim() ?? null;
      if (top && tag === EXIF_IFD_POINTER) {
        if (!readIfd(u32(entry + 8), false, depth + 1)) return false;
      }
    }
    return true;
  };
  const read = readIfd(u32(4), true, 0);
  let taken: CaptureDate | null = null;
  if (dateTime !== null) {
    const candidate: CaptureDate = { dateTime };
    if (offset !== null && OFFSET_PATTERN.test(offset))
      candidate.offset = offset;
    if (subSec !== null && SUB_SEC_PATTERN.test(subSec))
      candidate.subSec = subSec;
    if (isCaptureDate(candidate)) taken = candidate;
  }
  return { orientation, taken, identifies: read ? identifies : true };
}

/**
 * A big-endian TIFF block holding the orientation and, where given, the
 * capture time (in an EXIF sub-IFD), and nothing else. An invalid capture
 * date is left out rather than written.
 */
export function minimalTiff(
  orientation: number,
  taken: CaptureDate | null = null,
): Uint8Array {
  const date = taken && isCaptureDate(taken) ? taken : null;
  const subEntries: { tag: number; text: string }[] = [];
  if (date) {
    subEntries.push({ tag: DATE_TIME_ORIGINAL, text: date.dateTime });
    if (date.offset)
      subEntries.push({ tag: OFFSET_TIME_ORIGINAL, text: date.offset });
    if (date.subSec)
      subEntries.push({ tag: SUB_SEC_TIME_ORIGINAL, text: date.subSec });
  }
  const topCount = date ? 2 : 1;
  const topSize = 2 + topCount * 12 + 4;
  const subAt = 8 + topSize;
  const subSize = date ? 2 + subEntries.length * 12 + 4 : 0;
  let dataAt = subAt + subSize;
  const values: { at: number; bytes: number[] }[] = [];

  const out: number[] = [0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08];
  const push16 = (v: number) => out.push((v >> 8) & 0xff, v & 0xff);
  const push32 = (v: number) =>
    out.push((v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff);

  push16(topCount);
  // Orientation: SHORT, one value, left-justified in the value field.
  push16(ORIENTATION_TAG);
  push16(SHORT);
  push32(1);
  push16(orientation >= 1 && orientation <= 8 ? orientation : 1);
  push16(0);
  if (date) {
    push16(EXIF_IFD_POINTER);
    push16(LONG);
    push32(1);
    push32(subAt);
  }
  push32(0); // no next IFD

  if (date) {
    push16(subEntries.length);
    for (const { tag, text } of subEntries) {
      const bytes = [...text].map((c) => c.charCodeAt(0) & 0x7f);
      bytes.push(0);
      push16(tag);
      push16(ASCII);
      push32(bytes.length);
      if (bytes.length <= 4) {
        for (let i = 0; i < 4; i++) out.push(bytes[i] ?? 0);
      } else {
        push32(dataAt);
        values.push({ at: dataAt, bytes });
        dataAt += bytes.length + (bytes.length % 2);
      }
    }
    push32(0);
    for (const value of values) {
      out.push(...value.bytes);
      if (value.bytes.length % 2) out.push(0);
    }
  }
  return Uint8Array.from(out);
}

/** An APP1 EXIF payload: the `Exif\0\0` header, then {@link minimalTiff}. */
export function exifPayload(
  orientation: number,
  taken: CaptureDate | null = null,
): Uint8Array {
  const tiff = minimalTiff(orientation, taken);
  const out = new Uint8Array(EXIF_HEADER.length + tiff.length);
  for (let i = 0; i < EXIF_HEADER.length; i++)
    out[i] = EXIF_HEADER.charCodeAt(i);
  out.set(tiff, EXIF_HEADER.length);
  return out;
}

/** A Date as EXIF's capture time in the device's own time zone. */
export function captureDateOf(date: Date): CaptureDate {
  const two = (n: number) => String(n).padStart(2, "0");
  const minutes = -date.getTimezoneOffset();
  const sign = minutes >= 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  return {
    dateTime: `${date.getFullYear()}:${two(date.getMonth() + 1)}:${two(date.getDate())} ${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`,
    offset: `${sign}${two(Math.floor(abs / 60))}:${two(abs % 60)}`,
  };
}

/**
 * A capture date as a moment: at its recorded offset where it has one, else
 * in the device's own time zone, as a photo library reads it. `null` for a
 * date that isn't in EXIF's shape.
 */
export function captureDateToDate(taken: CaptureDate): Date | null {
  if (!isCaptureDate(taken)) return null;
  const [day, time] = taken.dateTime.split(" ") as [string, string];
  const [y, mo, d] = day.split(":").map(Number) as [number, number, number];
  const [h, mi, se] = time.split(":").map(Number) as [number, number, number];
  // Floored, so 0.9996 s stays in its second rather than writing ".1000".
  const ms = taken.subSec ? Math.floor(Number(`0.${taken.subSec}`) * 1000) : 0;
  const date = taken.offset
    ? new Date(
        `${String(y).padStart(4, "0")}-${pad(mo)}-${pad(d)}T${pad(h)}:${pad(mi)}:${pad(se)}.${String(ms).padStart(3, "0")}${taken.offset}`,
      )
    : new Date(y, mo - 1, d, h, mi, se, ms);
  return Number.isNaN(date.getTime()) ? null : date;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * The capture date a camera or picker reported in its `exif` dictionary
 * (`expo-image-picker`'s `asset.exif`), or `null`. iOS nests the EXIF tags
 * under `{Exif}`; Android lists them flat.
 */
export function captureDateFromExifRecord(
  exif: Record<string, unknown> | null | undefined,
): CaptureDate | null {
  if (!exif) return null;
  const nested = exif["{Exif}"];
  const source =
    nested && typeof nested === "object"
      ? (nested as Record<string, unknown>)
      : exif;
  const text = (key: string): string | null => {
    const value = source[key] ?? exif[key];
    return typeof value === "string" ? value.trim() : null;
  };
  const dateTime = text("DateTimeOriginal");
  if (!dateTime) return null;
  const taken: CaptureDate = { dateTime };
  const offset = text("OffsetTimeOriginal");
  if (offset && OFFSET_PATTERN.test(offset)) taken.offset = offset;
  const subSec = text("SubsecTimeOriginal") ?? text("SubSecTimeOriginal");
  if (subSec && SUB_SEC_PATTERN.test(subSec)) taken.subSec = subSec;
  return isCaptureDate(taken) ? taken : null;
}

// ── JPEG ──────────────────────────────────────────────────────────────────

const SOI_LENGTH = 2;
const APP0 = 0xe0;
const APP1 = 0xe1;
const SOS = 0xda;
const EOI = 0xd9;

function isJpegBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

function isExifPayload(bytes: Uint8Array, at: number): boolean {
  for (let i = 0; i < EXIF_HEADER.length; i++) {
    if (bytes[at + i] !== EXIF_HEADER.charCodeAt(i)) return false;
  }
  return true;
}

interface JpegHeaderSegment {
  marker: number;
  /** The segment's first byte (its 0xFF). */
  start: number;
  /** One past its last byte. */
  end: number;
}

/**
 * A JPEG's header segments up to its first scan, or `null` if malformed.
 * With `partial`, a head cut off before the scan (a range read) returns the
 * whole segments it holds rather than `null`.
 */
function jpegHeaderSegments(
  bytes: Uint8Array,
  partial = false,
): JpegHeaderSegment[] | null {
  if (!isJpegBytes(bytes)) return null;
  const segments: JpegHeaderSegment[] = [];
  let i = SOI_LENGTH;
  for (;;) {
    if (i + 3 >= bytes.length) return partial ? segments : null;
    if (bytes[i] !== 0xff) return null;
    while (i + 1 < bytes.length && bytes[i + 1] === 0xff) i++;
    const marker = bytes[i + 1]!;
    if (marker === EOI) return null;
    if (marker === SOS) return segments;
    const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
    const end = i + 2 + length;
    if (length < 2) return null;
    if (end > bytes.length) return partial ? segments : null;
    segments.push({ marker, start: i, end });
    i = end;
  }
}

/**
 * What a JPEG's own EXIF block says, or `null` when it has none. `bytes` may
 * be only the file's head (a range read): an EXIF block wholly inside it is
 * read even when the rest of the header runs past it.
 */
export function jpegExif(bytes: Uint8Array): ExifSummary | null {
  const segments = jpegHeaderSegments(bytes, true);
  if (!segments) return null;
  for (const segment of segments) {
    if (segment.marker === APP1 && isExifPayload(bytes, segment.start + 4)) {
      return readExif(
        bytes.subarray(segment.start + 4 + EXIF_HEADER.length, segment.end),
      );
    }
  }
  return null;
}

/**
 * The JPEG with its EXIF replaced by a minimal block of the orientation and
 * capture time, right after its JFIF header (or its start marker). Every other
 * segment, and every pixel, is copied as it is. `null` when the bytes aren't
 * a JPEG this can read, which the caller then leaves as they are.
 */
export function jpegWithExif(
  bytes: Uint8Array,
  orientation: number,
  taken: CaptureDate | null,
): Uint8Array | null {
  const segments = jpegHeaderSegments(bytes);
  if (!segments) return null;
  const payload = exifPayload(orientation, taken);
  const segmentLength = payload.length + 2;
  if (segmentLength > 0xffff) return null;
  const app1 = new Uint8Array(4 + payload.length);
  app1[0] = 0xff;
  app1[1] = APP1;
  app1[2] = (segmentLength >> 8) & 0xff;
  app1[3] = segmentLength & 0xff;
  app1.set(payload, 4);

  const parts: Uint8Array[] = [bytes.subarray(0, SOI_LENGTH)];
  let placed = false;
  let copyFrom = SOI_LENGTH;
  for (const segment of segments) {
    const oldExif =
      segment.marker === APP1 && isExifPayload(bytes, segment.start + 4);
    if (oldExif) {
      parts.push(bytes.subarray(copyFrom, segment.start));
      copyFrom = segment.end;
    }
    if (!placed && segment.marker !== APP0) {
      // Before the first segment that isn't JFIF: after any JFIF header.
      if (!oldExif) {
        parts.push(bytes.subarray(copyFrom, segment.start));
        copyFrom = segment.start;
      }
      parts.push(app1);
      placed = true;
    }
  }
  const tail = bytes.subarray(copyFrom);
  if (!placed) {
    // Only JFIF (or nothing) before the scan: the block goes just before it.
    const scan =
      segments.length > 0 ? segments[segments.length - 1]!.end : SOI_LENGTH;
    parts.push(bytes.subarray(copyFrom, scan), app1, bytes.subarray(scan));
  } else {
    parts.push(tail);
  }
  let size = 0;
  for (const part of parts) size += part.length;
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

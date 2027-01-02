/**
 * Strips location and device data from an MP4 or QuickTime video before it
 * leaves the device (#3478; the owner's pick, 2026-12-07: "web strips
 * location data from MP4 and MOV in the browser before upload", and if that
 * can't be done reliably, nothing ships without it). The phone cleans its
 * videos with the same rules (#9544).
 *
 * It reads the file through a `VideoBytes` and answers patches: the web lays
 * them over a Blob, the phone writes them into its own copy of the file. Both
 * then run `assertNoLocationText` on the result.
 *
 * It keeps only what plays the picture and the sound, by allowlist, and
 * blanks everything else, because location hides in many places:
 * - `udta` boxes in the movie and in each track (`©xyz` ISO 6709 strings,
 *   3GPP `loci`, `©mak`/`©mod` device names, Canon/Sony maker boxes, the
 *   QuickTime `XMP_` packet),
 * - `meta` boxes there (Apple's `keys` + `ilst` with
 *   `com.apple.quicktime.location.ISO6709`, make, model and software),
 * - `uuid` boxes (XMP in MP4 sits in one) and vendor boxes such as a
 *   dashcam's `gps ` index, at the top level or in the movie,
 * - every track that is not video or sound: timed metadata (GoPro `gpmd`,
 *   Google `camm`, Apple `mebx`), a drone's caption track writing
 *   "GPS (lon, lat, alt)" per frame, timecode and chapter tracks. Their
 *   samples in `mdat` are zeroed too.
 *
 * Each blanked box is renamed `free` and its bytes zeroed. No box changes length, so every
 * chunk offset in the file still points at the same bytes and the video and
 * sound are byte-for-byte what was recorded. Rotation lives in `tkhd`, which
 * is kept.
 *
 * Fails closed: a file this can't walk, whose `moov` is missing, compressed
 * or over 32 MB, a fragmented file with a track it would have to blank, or
 * an output that still carries a location marker anywhere in its bytes,
 * throws `VideoPrepareError` and is never sent.
 */

/** A video file's bytes, wherever the host keeps them. */
export interface VideoBytes {
  readonly size: number;
  /** The bytes from `start` up to `end`, which is never past `size`. */
  read(start: number, end: number): Promise<Uint8Array>;
  /** The first of `words` found in the bytes, where the host can look faster than by reading them all. */
  find?(words: readonly string[]): Promise<string | null>;
}

/** Bytes to put at `start`, as long as what they replace; zeros when `bytes` is absent. */
export type VideoPatch = { start: number; end: number; bytes?: Uint8Array };

export class VideoPrepareError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`Frapp couldn't prepare this video (${reason})`);
    this.reason = reason;
    this.name = "VideoPrepareError";
  }
}

/** The largest `moov` read into memory (a 3-minute phone video's is ~1 MB). */
const MAX_MOOV_BYTES = 32 * 1024 * 1024;

/** Top-level boxes kept; any other is blanked without being read. */
const TOP_LEVEL_KEPT = new Set([
  "ftyp",
  "moov",
  "mdat",
  "free",
  "skip",
  "wide",
  // Fragmented MP4 (a browser recorder's).
  "moof",
  "mfra",
  "styp",
  "sidx",
  "ssix",
  "prft",
  "emsg",
  "pdin",
]);

/** Children of `moov` kept; `cmov` (a compressed movie) is refused. */
const MOOV_KEPT = new Set([
  "mvhd",
  "trak",
  "iods",
  "mvex",
  "free",
  "skip",
  "wide",
]);

/** Children of a kept `trak`; any other (`udta`, `meta`, `uuid`…) is blanked. */
const TRAK_KEPT = new Set([
  "tkhd",
  "mdia",
  "edts",
  "tref",
  "tapt",
  "load",
  "free",
  "skip",
  "wide",
]);

/** The only track handlers kept: the picture and the sound. */
const KEPT_HANDLERS = new Set(["vide", "soun"]);

/**
 * Byte strings that must not survive in the patched `moov`: a check after the
 * patch, so a box this walker didn't expect can't carry a location out.
 */
const FORBIDDEN_MARKERS = ["\u00a9xyz", "loci", "ISO6709", "location"];

/**
 * Text that names a location in any container, searched for in the whole
 * output: long enough that compressed video won't contain one by chance.
 * A host's `find` is given these.
 */
export const VIDEO_LOCATION_TEXT: readonly string[] = [
  "ISO6709",
  "location",
  "LOCATION",
  "GPSLatitude",
  "GPSLongitude",
];

interface BoxHeader {
  type: string;
  /** Offset of the box's first byte. */
  start: number;
  /** Offset just past the box. */
  end: number;
  /** Offset of the payload (after size, type, largesize and uuid). */
  payload: number;
}

type ByteRange = { start: number; end: number };

const FREE = [0x66, 0x72, 0x65, 0x65]; // "free"

function fourcc(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + 4));
}

function readU32(view: DataView, at: number): number {
  return view.getUint32(at);
}

function readU64(view: DataView, at: number): number {
  const high = view.getUint32(at);
  const low = view.getUint32(at + 4);
  const value = high * 2 ** 32 + low;
  if (!Number.isSafeInteger(value))
    throw new VideoPrepareError("box too large");
  return value;
}

/**
 * Reads one box header at `at` from a buffer whose byte 0 sits at `base` in
 * the file. `limit` is where the parent ends (file offsets).
 */
function headerIn(
  bytes: Uint8Array,
  at: number,
  base: number,
  limit: number,
): BoxHeader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (at + 8 > bytes.byteLength) throw new VideoPrepareError("truncated box");
  let size = readU32(view, at);
  const type = fourcc(bytes, at + 4);
  let headerLength = 8;
  if (size === 1) {
    if (at + 16 > bytes.byteLength)
      throw new VideoPrepareError("truncated box");
    size = readU64(view, at + 8);
    headerLength = 16;
  } else if (size === 0) {
    size = limit - (base + at);
  }
  if (type === "uuid") headerLength += 16;
  const start = base + at;
  const end = start + size;
  if (size < headerLength || end > limit)
    throw new VideoPrepareError("bad box size");
  return { type, start, end, payload: start + headerLength };
}

/**
 * Reads `length` bytes at `offset` of the file, or fewer where the file ends
 * first. A host that answers any other number of bytes is refused, so no
 * part of a file goes unread.
 */
async function readRange(
  file: VideoBytes,
  offset: number,
  length: number,
): Promise<Uint8Array> {
  const end = Math.min(offset + length, file.size);
  if (end <= offset) return new Uint8Array(0);
  const bytes = await file.read(offset, end);
  if (bytes.byteLength !== end - offset)
    throw new VideoPrepareError("short read");
  return bytes;
}

/** Lists the file's top-level boxes by reading only their headers. */
async function topLevelBoxes(file: VideoBytes): Promise<BoxHeader[]> {
  const boxes: BoxHeader[] = [];
  let offset = 0;
  while (offset < file.size) {
    const head = await readRange(file, offset, 16);
    const box = headerIn(head, 0, offset, file.size);
    boxes.push(box);
    offset = box.end;
    if (boxes.length > 10_000) throw new VideoPrepareError("too many boxes");
  }
  return boxes;
}

/** Children of a box held in `moov` (offsets relative to the moov buffer). */
function childrenOf(
  moov: Uint8Array,
  box: BoxHeader,
  moovStart: number,
): BoxHeader[] {
  const children: BoxHeader[] = [];
  let at = box.payload - moovStart;
  const end = box.end - moovStart;
  while (at < end) {
    const child = headerIn(moov, at, moovStart, box.end);
    children.push(child);
    at = child.end - moovStart;
  }
  return children;
}

function child(
  moov: Uint8Array,
  box: BoxHeader | undefined,
  type: string,
  moovStart: number,
) {
  if (!box) return undefined;
  return childrenOf(moov, box, moovStart).find((c) => c.type === type);
}

/** Renames a box in the moov buffer to `free` and zeroes everything after its header. */
function blankInMoov(moov: Uint8Array, box: BoxHeader, moovStart: number) {
  const at = box.start - moovStart;
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const isLarge = readU32(view, at) === 1;
  moov.set(FREE, at + 4);
  moov.fill(0, at + (isLarge ? 16 : 8), box.end - moovStart);
}

/** Whether a `trak` is the picture or the sound; every other track is blanked. */
function isPictureOrSound(
  moov: Uint8Array,
  trak: BoxHeader,
  moovStart: number,
): boolean {
  const mdia = child(moov, trak, "mdia", moovStart);
  const hdlr = child(moov, mdia, "hdlr", moovStart);
  // version+flags (4), pre_defined (4), handler_type (4)
  if (!hdlr || hdlr.payload + 12 > hdlr.end) return false;
  return KEPT_HANDLERS.has(fourcc(moov, hdlr.payload - moovStart + 8));
}

function sampleTable(moov: Uint8Array, trak: BoxHeader, moovStart: number) {
  const stbl = child(
    moov,
    child(moov, child(moov, trak, "mdia", moovStart), "minf", moovStart),
    "stbl",
    moovStart,
  );
  if (!stbl) return undefined;
  const boxes = childrenOf(moov, stbl, moovStart);
  const find = (type: string) => boxes.find((b) => b.type === type);
  return {
    stsd: find("stsd"),
    stsz: find("stsz") ?? find("stz2"),
    stsc: find("stsc"),
    stco: find("stco"),
    co64: find("co64"),
  };
}

/**
 * The file byte ranges holding a track's samples, from its sample table.
 * Throws on anything it can't read exactly.
 */
function sampleRanges(
  moov: Uint8Array,
  trak: BoxHeader,
  moovStart: number,
  fileSize: number,
): ByteRange[] {
  const table = sampleTable(moov, trak, moovStart);
  if (!table?.stsz || !table.stsc || !(table.stco || table.co64)) {
    throw new VideoPrepareError("unreadable metadata track");
  }
  if (table.stsz.type !== "stsz")
    throw new VideoPrepareError("compact sample sizes");
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const at = (box: BoxHeader) => box.payload - moovStart;

  const stszAt = at(table.stsz);
  const uniformSize = readU32(view, stszAt + 4);
  const sampleCount = readU32(view, stszAt + 8);
  const sizeOf = (i: number) =>
    uniformSize !== 0 ? uniformSize : readU32(view, stszAt + 12 + i * 4);
  if (
    uniformSize === 0 &&
    stszAt + 12 + sampleCount * 4 > table.stsz.end - moovStart
  ) {
    throw new VideoPrepareError("bad sample sizes");
  }

  const offsetsBox = (table.co64 ?? table.stco)!;
  const offAt = at(offsetsBox);
  const chunkCount = readU32(view, offAt + 4);
  const wide = offsetsBox.type === "co64";
  if (offAt + 8 + chunkCount * (wide ? 8 : 4) > offsetsBox.end - moovStart) {
    throw new VideoPrepareError("bad chunk offsets");
  }
  const chunkOffset = (i: number) =>
    wide ? readU64(view, offAt + 8 + i * 8) : readU32(view, offAt + 8 + i * 4);

  const stscAt = at(table.stsc);
  const runCount = readU32(view, stscAt + 4);
  if (stscAt + 8 + runCount * 12 > table.stsc.end - moovStart)
    throw new VideoPrepareError("bad sample-to-chunk");

  const ranges: ByteRange[] = [];
  let sample = 0;
  for (let run = 0; run < runCount; run++) {
    const firstChunk = readU32(view, stscAt + 8 + run * 12) - 1;
    const perChunk = readU32(view, stscAt + 8 + run * 12 + 4);
    const nextFirst =
      run + 1 < runCount
        ? readU32(view, stscAt + 8 + (run + 1) * 12) - 1
        : chunkCount;
    for (
      let chunk = firstChunk;
      chunk < nextFirst && chunk < chunkCount;
      chunk++
    ) {
      let length = 0;
      for (let s = 0; s < perChunk && sample < sampleCount; s++, sample++)
        length += sizeOf(sample);
      const start = chunkOffset(chunk);
      if (start + length > fileSize)
        throw new VideoPrepareError("sample past end of file");
      if (length > 0) ranges.push({ start, end: start + length });
    }
  }
  if (sample !== sampleCount)
    throw new VideoPrepareError("sample count mismatch");
  return ranges;
}

function containsMarker(bytes: Uint8Array): string | undefined {
  // latin1 keeps one char per byte, so indexOf finds the raw markers.
  const text = latin1(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (const marker of FORBIDDEN_MARKERS) {
    let at = text.indexOf(marker);
    while (at !== -1) {
      // A four-letter marker only counts as a box type: the four bytes before
      // it are a plausible box size. Without that, a chance match in a sample
      // table would refuse an ordinary video.
      if (marker.length > 4) return marker;
      if (at >= 4) {
        const size = view.getUint32(at - 4);
        if (size >= 8 && size <= 1_000_000) return marker;
      }
      at = text.indexOf(marker, at + 1);
    }
  }
  return undefined;
}

/** What `videoLocationPatches` removes, for tests and the proof. */
export interface StripReport {
  blankedBoxes: string[];
  blankedTracks: number;
  zeroedBytes: number;
}

/**
 * The patches that blank an MP4 or QuickTime file's location and device
 * metadata, in ascending order and never overlapping, and what they remove.
 * Throws `VideoPrepareError` when the file can't be prepared safely. The
 * caller applies them and then runs `assertNoLocationText` on the result.
 */
export async function videoLocationPatches(
  file: VideoBytes,
): Promise<{ patches: VideoPatch[]; report: StripReport }> {
  const boxes = await topLevelBoxes(file);
  const moovBox = boxes.find((b) => b.type === "moov");
  if (!moovBox) throw new VideoPrepareError("no moov");
  if (boxes.filter((b) => b.type === "moov").length > 1)
    throw new VideoPrepareError("two moov boxes");
  const moovLength = moovBox.end - moovBox.start;
  if (moovLength > MAX_MOOV_BYTES)
    throw new VideoPrepareError("moov too large");
  const fragmented = boxes.some((b) => b.type === "moof");

  // A copy, because it is patched in place and the host may have answered
  // with a view of bytes it still holds (`slice` on a Node Buffer is one too).
  const moov = new Uint8Array(await readRange(file, moovBox.start, moovLength));
  const moovStart = moovBox.start;
  const report: StripReport = {
    blankedBoxes: [],
    blankedTracks: 0,
    zeroedBytes: 0,
  };
  const zeroRanges: ByteRange[] = [];

  for (const box of childrenOf(moov, moovBox, moovStart)) {
    if (box.type === "cmov") throw new VideoPrepareError("compressed movie");
    if (!MOOV_KEPT.has(box.type)) {
      blankInMoov(moov, box, moovStart);
      report.blankedBoxes.push(`moov/${box.type}`);
      continue;
    }
    if (box.type !== "trak") continue;
    if (!isPictureOrSound(moov, box, moovStart)) {
      // Fragmented files keep samples in `moof`/`trun`, which this doesn't walk.
      if (fragmented)
        throw new VideoPrepareError("extra track in a fragmented file");
      zeroRanges.push(...sampleRanges(moov, box, moovStart, file.size));
      blankInMoov(moov, box, moovStart);
      report.blankedTracks += 1;
      continue;
    }
    for (const inner of childrenOf(moov, box, moovStart)) {
      if (!TRAK_KEPT.has(inner.type)) {
        blankInMoov(moov, inner, moovStart);
        report.blankedBoxes.push(`trak/${inner.type}`);
      }
    }
  }

  // Anything else at the top level: renamed and zeroed without reading it.
  const headerPatches: { offset: number; bytes: Uint8Array }[] = [];
  for (const box of boxes) {
    if (TOP_LEVEL_KEPT.has(box.type)) continue;
    const head = await readRange(file, box.start, 16);
    const isLarge =
      new DataView(head.buffer, head.byteOffset, head.byteLength).getUint32(
        0,
      ) === 1;
    const headerLength = isLarge ? 16 : 8;
    const patched = new Uint8Array(head.subarray(0, headerLength));
    patched.set(FREE, 4);
    headerPatches.push({ offset: box.start, bytes: patched });
    zeroRanges.push({ start: box.start + headerLength, end: box.end });
    report.blankedBoxes.push(box.type);
  }

  const leftover = containsMarker(moov);
  if (leftover) throw new VideoPrepareError(`still names ${leftover}`);

  const patches = mergePatches(moovBox, moov, headerPatches, zeroRanges);
  report.zeroedBytes = zeroRanges.reduce(
    (sum, r) => sum + (r.end - r.start),
    0,
  );
  return { patches, report };
}

/** The container a video's bytes are, whatever its name says. */
export type VideoContainer = "isobmff" | "webm";

const ISOBMFF_FIRST_BOXES = new Set([
  "ftyp",
  "moov",
  "mdat",
  "wide",
  "free",
  "skip",
  "styp",
]);

/**
 * Reads a file's first bytes: MP4 and QuickTime open with a box (`ftyp`
 * usually), WebM with the EBML magic. Null for anything else. The name and
 * the browser's type are a sender's word; a renamed MOV is still a MOV.
 */
export async function sniffVideoContainer(
  file: VideoBytes,
): Promise<VideoContainer | null> {
  const head = await readRange(file, 0, 12);
  if (
    head.length >= 4 &&
    head[0] === 0x1a &&
    head[1] === 0x45 &&
    head[2] === 0xdf &&
    head[3] === 0xa3
  ) {
    return "webm";
  }
  if (head.length >= 8 && ISOBMFF_FIRST_BOXES.has(fourcc(head, 4)))
    return "isobmff";
  return null;
}

/** How much of a file is read at once by {@link assertNoLocationText}. */
const SCAN_CHUNK = 4 * 1024 * 1024;

/**
 * Throws when a location marker appears anywhere in `file`'s bytes. The last
 * check on a stripped MP4, and the only one a WebM gets: a browser writes no
 * location into one, but a WebM converted from a phone's MOV can carry its
 * tags (a Matroska `LOCATION`, or the Apple key), and then it is refused.
 */
export async function assertNoLocationText(file: VideoBytes): Promise<void> {
  if (file.find) {
    const found = await file.find(VIDEO_LOCATION_TEXT);
    if (found) throw new VideoPrepareError(`still names ${found}`);
    return;
  }
  const overlap = Math.max(...VIDEO_LOCATION_TEXT.map((m) => m.length)) - 1;
  for (let offset = 0; offset < file.size; offset += SCAN_CHUNK) {
    const text = latin1(await readRange(file, offset, SCAN_CHUNK + overlap));
    const found = VIDEO_LOCATION_TEXT.find((marker) => text.includes(marker));
    if (found) throw new VideoPrepareError(`still names ${found}`);
  }
}

/** Bytes as a one-char-per-byte string, in slices under every engine's argument limit. */
function latin1(bytes: Uint8Array): string {
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  }
  return parts.join("");
}

function mergePatches(
  moovBox: BoxHeader,
  moov: Uint8Array,
  headers: { offset: number; bytes: Uint8Array }[],
  zeros: ByteRange[],
): VideoPatch[] {
  const patches: VideoPatch[] = [
    { start: moovBox.start, end: moovBox.end, bytes: moov },
    ...headers.map((h) => ({
      start: h.offset,
      end: h.offset + h.bytes.byteLength,
      bytes: h.bytes,
    })),
  ];
  // Zero ranges never overlap moov (samples live in mdat) or a box header.
  for (const zero of zeros) {
    if (zero.start < moovBox.end && zero.end > moovBox.start) {
      throw new VideoPrepareError("sample inside moov");
    }
    patches.push({ start: zero.start, end: zero.end });
  }
  patches.sort((a, b) => a.start - b.start);
  const merged: VideoPatch[] = [];
  for (const patch of patches) {
    const last = merged[merged.length - 1];
    if (last && patch.start < last.end) {
      // Two zero ranges may touch or overlap (a chunk shared by runs); join them.
      if (!last.bytes && !patch.bytes) {
        last.end = Math.max(last.end, patch.end);
        continue;
      }
      throw new VideoPrepareError("overlapping patches");
    }
    merged.push({ ...patch });
  }
  return merged;
}

const ZERO_CHUNK = new Uint8Array(1024 * 1024);

/**
 * The patches as bytes to write at offsets, in ascending order, for a host
 * that changes its own copy of the file. A zeroed range comes in pieces of at
 * most 1 MB, so a long one is never held in memory whole. The zeros are one
 * shared buffer: write them out, never into them.
 */
export function videoPatchWrites(
  patches: readonly VideoPatch[],
): { offset: number; bytes: Uint8Array }[] {
  const writes: { offset: number; bytes: Uint8Array }[] = [];
  for (const patch of [...patches].sort((a, b) => a.start - b.start)) {
    if (patch.bytes) {
      writes.push({ offset: patch.start, bytes: patch.bytes });
      continue;
    }
    for (let at = patch.start; at < patch.end; at += ZERO_CHUNK.byteLength) {
      const length = Math.min(ZERO_CHUNK.byteLength, patch.end - at);
      writes.push({
        offset: at,
        bytes:
          length === ZERO_CHUNK.byteLength
            ? ZERO_CHUNK
            : ZERO_CHUNK.subarray(0, length),
      });
    }
  }
  return writes;
}

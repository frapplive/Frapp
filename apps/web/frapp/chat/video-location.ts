/**
 * Strips location and device data from an MP4 or QuickTime video before it
 * leaves the browser (#3478; the owner's pick, 2026-12-07: "web strips
 * location data from MP4 and MOV in the browser before upload", and if that
 * can't be done reliably, nothing ships without it).
 *
 * Where a phone or camera writes location in these files, all of it is
 * metadata the player never needs:
 * - `udta` boxes in the movie and in each track (`©xyz` ISO 6709 strings,
 *   3GPP `loci`, `©mak`/`©mod` device names, Canon/Sony maker boxes, the
 *   QuickTime `XMP_` packet),
 * - `meta` boxes there (Apple's `keys` + `ilst` with
 *   `com.apple.quicktime.location.ISO6709`, make, model and software),
 * - `uuid` boxes anywhere we look (XMP in MP4 sits in one),
 * - timed metadata tracks (GoPro `gpmd`, Google `camm`, Apple `mebx`), whose
 *   samples in `mdat` carry GPS per frame.
 *
 * Each such box is renamed `free` and its bytes zeroed; a metadata track's
 * samples are zeroed in place in `mdat`. No box changes length, so every
 * chunk offset in the file still points at the same bytes and the video and
 * sound are byte-for-byte what was recorded. Rotation lives in `tkhd`, which
 * is kept.
 *
 * Fails closed: a file this can't walk, whose `moov` is missing or over
 * 32 MB, or that still names a location after patching, throws
 * `VideoPrepareError` and is never sent.
 */

export class VideoPrepareError extends Error {
  readonly reason: string;

  constructor(reason: string) {
    super(`Frapp couldn't prepare this video (${reason})`);
    this.reason = reason;
    this.name = "VideoPrepareError";
  }
}

/** The largest `moov` read into memory (a 3-minute phone video's is ~1 MB). */
export const MAX_MOOV_BYTES = 32 * 1024 * 1024;

/** Box types blanked wherever they are found at the levels walked. */
const METADATA_BOXES = new Set(["udta", "meta", "uuid", "XMP_"]);

/** Handler types of timed metadata tracks. */
const METADATA_HANDLERS = new Set(["meta", "camm"]);

/** Sample entry formats that carry per-frame telemetry, whatever the handler. */
const METADATA_SAMPLE_FORMATS = new Set(["gpmd", "camm", "mebx"]);

/**
 * Byte strings that must not survive in the patched `moov`: a check after the
 * patch, so a box this walker didn't expect can't carry a location out.
 */
const FORBIDDEN_MARKERS = ["©xyz", "loci", "ISO6709", "location"];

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
  if (!Number.isSafeInteger(value)) throw new VideoPrepareError("box too large");
  return value;
}

/**
 * Reads one box header at `at` from a buffer whose byte 0 sits at `base` in
 * the file. `limit` is where the parent ends (file offsets).
 */
function headerIn(bytes: Uint8Array, at: number, base: number, limit: number): BoxHeader {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (at + 8 > bytes.byteLength) throw new VideoPrepareError("truncated box");
  let size = readU32(view, at);
  const type = fourcc(bytes, at + 4);
  let headerLength = 8;
  if (size === 1) {
    if (at + 16 > bytes.byteLength) throw new VideoPrepareError("truncated box");
    size = readU64(view, at + 8);
    headerLength = 16;
  } else if (size === 0) {
    size = limit - (base + at);
  }
  if (type === "uuid") headerLength += 16;
  const start = base + at;
  const end = start + size;
  if (size < headerLength || end > limit) throw new VideoPrepareError("bad box size");
  return { type, start, end, payload: start + headerLength };
}

/** Reads `length` bytes at `offset` of the file. */
async function readRange(file: Blob, offset: number, length: number): Promise<Uint8Array> {
  return new Uint8Array(await file.slice(offset, offset + length).arrayBuffer());
}

/** Lists the file's top-level boxes by reading only their headers. */
async function topLevelBoxes(file: Blob): Promise<BoxHeader[]> {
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
function childrenOf(moov: Uint8Array, box: BoxHeader, moovStart: number): BoxHeader[] {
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

function child(moov: Uint8Array, box: BoxHeader | undefined, type: string, moovStart: number) {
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

/** Whether a `trak` is a timed metadata track. */
function isMetadataTrack(moov: Uint8Array, trak: BoxHeader, moovStart: number): boolean {
  const mdia = child(moov, trak, "mdia", moovStart);
  const hdlr = child(moov, mdia, "hdlr", moovStart);
  if (hdlr) {
    // version+flags (4), pre_defined (4), handler_type (4)
    const handler = fourcc(moov, hdlr.payload - moovStart + 8);
    if (METADATA_HANDLERS.has(handler)) return true;
  }
  const stsd = sampleTable(moov, trak, moovStart)?.stsd;
  if (stsd) {
    // version+flags (4), entry_count (4), then entries: size (4), format (4)
    const at = stsd.payload - moovStart + 8;
    if (at + 8 <= stsd.end - moovStart && METADATA_SAMPLE_FORMATS.has(fourcc(moov, at + 4))) {
      return true;
    }
  }
  return false;
}

function sampleTable(moov: Uint8Array, trak: BoxHeader, moovStart: number) {
  const stbl = child(moov, child(moov, child(moov, trak, "mdia", moovStart), "minf", moovStart), "stbl", moovStart);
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
function sampleRanges(moov: Uint8Array, trak: BoxHeader, moovStart: number, fileSize: number): ByteRange[] {
  const table = sampleTable(moov, trak, moovStart);
  if (!table?.stsz || !table.stsc || !(table.stco || table.co64)) {
    throw new VideoPrepareError("unreadable metadata track");
  }
  if (table.stsz.type !== "stsz") throw new VideoPrepareError("compact sample sizes");
  const view = new DataView(moov.buffer, moov.byteOffset, moov.byteLength);
  const at = (box: BoxHeader) => box.payload - moovStart;

  const stszAt = at(table.stsz);
  const uniformSize = readU32(view, stszAt + 4);
  const sampleCount = readU32(view, stszAt + 8);
  const sizeOf = (i: number) => (uniformSize !== 0 ? uniformSize : readU32(view, stszAt + 12 + i * 4));
  if (uniformSize === 0 && stszAt + 12 + sampleCount * 4 > table.stsz.end - moovStart) {
    throw new VideoPrepareError("bad sample sizes");
  }

  const offsetsBox = (table.co64 ?? table.stco)!;
  const offAt = at(offsetsBox);
  const chunkCount = readU32(view, offAt + 4);
  const wide = offsetsBox.type === "co64";
  if (offAt + 8 + chunkCount * (wide ? 8 : 4) > offsetsBox.end - moovStart) {
    throw new VideoPrepareError("bad chunk offsets");
  }
  const chunkOffset = (i: number) => (wide ? readU64(view, offAt + 8 + i * 8) : readU32(view, offAt + 8 + i * 4));

  const stscAt = at(table.stsc);
  const runCount = readU32(view, stscAt + 4);
  if (stscAt + 8 + runCount * 12 > table.stsc.end - moovStart) throw new VideoPrepareError("bad sample-to-chunk");

  const ranges: ByteRange[] = [];
  let sample = 0;
  for (let run = 0; run < runCount; run++) {
    const firstChunk = readU32(view, stscAt + 8 + run * 12) - 1;
    const perChunk = readU32(view, stscAt + 8 + run * 12 + 4);
    const nextFirst = run + 1 < runCount ? readU32(view, stscAt + 8 + (run + 1) * 12) - 1 : chunkCount;
    for (let chunk = firstChunk; chunk < nextFirst && chunk < chunkCount; chunk++) {
      let length = 0;
      for (let s = 0; s < perChunk && sample < sampleCount; s++, sample++) length += sizeOf(sample);
      const start = chunkOffset(chunk);
      if (start + length > fileSize) throw new VideoPrepareError("sample past end of file");
      if (length > 0) ranges.push({ start, end: start + length });
    }
  }
  if (sample !== sampleCount) throw new VideoPrepareError("sample count mismatch");
  return ranges;
}

function containsMarker(bytes: Uint8Array): string | undefined {
  // latin1 keeps one char per byte, so indexOf finds the raw markers.
  let text = "";
  for (let i = 0; i < bytes.length; i += 65_536) {
    text += String.fromCharCode(...bytes.subarray(i, i + 65_536));
  }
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

/** What `stripVideoLocation` removed, for tests and the proof. */
export interface StripReport {
  blankedBoxes: string[];
  blankedTracks: number;
  zeroedBytes: number;
}

/**
 * Returns a copy of an MP4 or QuickTime file with its location and device
 * metadata blanked, and what was removed. Throws `VideoPrepareError` when the
 * file can't be prepared safely.
 */
export async function stripVideoLocation(
  file: Blob,
): Promise<{ blob: Blob; report: StripReport }> {
  const boxes = await topLevelBoxes(file);
  const moovBox = boxes.find((b) => b.type === "moov");
  if (!moovBox) throw new VideoPrepareError("no moov");
  if (boxes.filter((b) => b.type === "moov").length > 1) throw new VideoPrepareError("two moov boxes");
  const moovLength = moovBox.end - moovBox.start;
  if (moovLength > MAX_MOOV_BYTES) throw new VideoPrepareError("moov too large");
  const fragmented = boxes.some((b) => b.type === "moof");

  const moov = await readRange(file, moovBox.start, moovLength);
  if (moov.byteLength !== moovLength) throw new VideoPrepareError("short read");
  const moovStart = moovBox.start;
  const report: StripReport = { blankedBoxes: [], blankedTracks: 0, zeroedBytes: 0 };
  const zeroRanges: ByteRange[] = [];

  for (const box of childrenOf(moov, moovBox, moovStart)) {
    if (METADATA_BOXES.has(box.type)) {
      blankInMoov(moov, box, moovStart);
      report.blankedBoxes.push(`moov/${box.type}`);
      continue;
    }
    if (box.type !== "trak") continue;
    if (isMetadataTrack(moov, box, moovStart)) {
      // Fragmented files keep samples in `moof`/`trun`, which this doesn't walk.
      if (fragmented) throw new VideoPrepareError("metadata track in a fragmented file");
      zeroRanges.push(...sampleRanges(moov, box, moovStart, file.size));
      blankInMoov(moov, box, moovStart);
      report.blankedTracks += 1;
      continue;
    }
    for (const inner of childrenOf(moov, box, moovStart)) {
      if (METADATA_BOXES.has(inner.type)) {
        blankInMoov(moov, inner, moovStart);
        report.blankedBoxes.push(`trak/${inner.type}`);
      }
    }
  }

  // Metadata outside moov: renamed and zeroed without reading the payload.
  const headerPatches: { offset: number; bytes: Uint8Array }[] = [];
  for (const box of boxes) {
    if (!METADATA_BOXES.has(box.type)) continue;
    const head = await readRange(file, box.start, 16);
    const isLarge = new DataView(head.buffer).getUint32(0) === 1;
    const headerLength = isLarge ? 16 : 8;
    const patched = head.slice(0, headerLength);
    patched.set(FREE, 4);
    headerPatches.push({ offset: box.start, bytes: patched });
    zeroRanges.push({ start: box.start + headerLength, end: box.end });
    report.blankedBoxes.push(box.type);
  }

  const leftover = containsMarker(moov);
  if (leftover) throw new VideoPrepareError(`still names ${leftover}`);

  const patches = mergePatches(moovBox, moov, headerPatches, zeroRanges);
  report.zeroedBytes = zeroRanges.reduce((sum, r) => sum + (r.end - r.start), 0);
  return { blob: assemble(file, patches), report };
}

type Patch = { start: number; end: number; bytes?: Uint8Array };

function mergePatches(
  moovBox: BoxHeader,
  moov: Uint8Array,
  headers: { offset: number; bytes: Uint8Array }[],
  zeros: ByteRange[],
): Patch[] {
  const patches: Patch[] = [
    { start: moovBox.start, end: moovBox.end, bytes: moov },
    ...headers.map((h) => ({ start: h.offset, end: h.offset + h.bytes.byteLength, bytes: h.bytes })),
  ];
  // Zero ranges never overlap moov (samples live in mdat) or a box header.
  for (const zero of zeros) {
    if (zero.start < moovBox.end && zero.end > moovBox.start) {
      throw new VideoPrepareError("sample inside moov");
    }
    patches.push({ start: zero.start, end: zero.end });
  }
  patches.sort((a, b) => a.start - b.start);
  const merged: Patch[] = [];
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

function zeros(length: number): Uint8Array[] {
  const parts: Uint8Array[] = [];
  for (let left = length; left > 0; left -= ZERO_CHUNK.byteLength) {
    parts.push(left >= ZERO_CHUNK.byteLength ? ZERO_CHUNK : ZERO_CHUNK.subarray(0, left));
  }
  return parts;
}

/** Builds the output from untouched slices of the file and the patches. */
function assemble(file: Blob, patches: Patch[]): Blob {
  const parts: BlobPart[] = [];
  let at = 0;
  for (const patch of patches) {
    if (patch.start > at) parts.push(file.slice(at, patch.start));
    if (patch.bytes) parts.push(patch.bytes as Uint8Array<ArrayBuffer>);
    else parts.push(...(zeros(patch.end - patch.start) as Uint8Array<ArrayBuffer>[]));
    at = patch.end;
  }
  if (at < file.size) parts.push(file.slice(at));
  return new Blob(parts, { type: file.type });
}

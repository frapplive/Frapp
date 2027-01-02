// @vitest-environment node
/// <reference types="node" />
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  assertNoLocationText,
  sniffVideoContainer,
  VIDEO_LOCATION_TEXT,
  videoLocationPatches,
  videoPatchWrites,
  VideoPrepareError,
  type StripReport,
  type VideoBytes,
} from "./video-location";

const FIXTURES = path.join(__dirname, "video-fixtures");

/** A file held in memory, read as a host would read one from disk. */
function bytesOf(bytes: Uint8Array): VideoBytes {
  return {
    size: bytes.byteLength,
    read: async (start, end) => bytes.slice(start, end),
  };
}

function fixture(name: string): Buffer {
  return readFileSync(path.join(FIXTURES, name));
}

/** Patches a copy of `input` the way the phone does, and checks it as both apps must. */
async function strip(
  input: Buffer,
): Promise<{ after: Buffer; report: StripReport }> {
  const { patches, report } = await videoLocationPatches(bytesOf(input));
  const after = Buffer.from(input);
  for (const write of videoPatchWrites(patches))
    after.set(write.bytes, write.offset);
  await assertNoLocationText(bytesOf(after));
  return { after, report };
}

const LEAKS = [
  "©xyz",
  "loci",
  "ISO6709",
  "40.7306",
  "TestCam",
  "iPhone",
  "Apple",
];

function leaks(bytes: Buffer): string[] {
  return LEAKS.filter((marker) =>
    bytes.includes(Buffer.from(marker, "latin1")),
  );
}

// --- a tiny box builder for shapes ffmpeg won't write ---------------------

function box(type: string, ...parts: (Buffer | string)[]): Buffer {
  const payload = Buffer.concat(
    parts.map((p) => (typeof p === "string" ? Buffer.from(p, "latin1") : p)),
  );
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + payload.length, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, payload]);
}

function u32(...values: number[]): Buffer {
  const out = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => out.writeUInt32BE(v, i * 4));
  return out;
}

function hdlr(handler: string): Buffer {
  return box("hdlr", u32(0, 0), handler, u32(0, 0, 0), "\0");
}

/** A track whose one sample of `size` bytes sits at `offset`. */
function trak(
  handler: string,
  format: string,
  offset: number,
  size: number,
): Buffer {
  const stbl = box(
    "stbl",
    box("stsd", u32(0, 1), box(format, Buffer.alloc(8))),
    box("stsz", u32(0, 0, 1, size)),
    box("stsc", u32(0, 1, 1, 1, 1)),
    box("stco", u32(0, 1, offset)),
  );
  return box(
    "trak",
    box("tkhd", Buffer.alloc(84)),
    box("mdia", hdlr(handler), box("minf", stbl)),
  );
}

const VIDEO = Buffer.from("VIDEO-SAMPLE-BYTES", "latin1");
const GPS = Buffer.from("GPS+40.7306-073.9352", "latin1");

/** ftyp, mdat (video sample, then GPS sample), moov — like a phone's file. */
function phoneLikeFile(
  options: {
    fragmented?: boolean;
    xmp?: boolean;
    gpsTrack?: [string, string];
    gpsSample?: Buffer;
    topLevel?: Buffer;
  } = {},
): Buffer {
  const gpsSample = options.gpsSample ?? GPS;
  const ftyp = box("ftyp", "qt  ", u32(0), "qt  ");
  const mdatStart = ftyp.length;
  const mdat = box("mdat", VIDEO, gpsSample);
  const videoAt = mdatStart + 8;
  const gpsAt = videoAt + VIDEO.length;
  const appleMeta = box(
    "meta",
    hdlr("mdta"),
    box("keys", u32(0, 1), box("mdta", "com.apple.quicktime.location.ISO6709")),
    box(
      "ilst",
      box("\0\0\0\u0001", box("data", u32(1, 0), "+40.7306-073.9352/")),
    ),
  );
  const moov = box(
    "moov",
    box("mvhd", Buffer.alloc(100)),
    appleMeta,
    trak("vide", "avc1", videoAt, VIDEO.length),
    trak(...(options.gpsTrack ?? ["meta", "mebx"]), gpsAt, gpsSample.length),
  );
  const parts = [ftyp, mdat, moov];
  if (options.topLevel) parts.push(options.topLevel);
  if (options.xmp) {
    parts.push(
      box(
        "uuid",
        Buffer.alloc(16, 0xbe),
        "<x:xmpmeta>exif:GPSLatitude 40.7306</x:xmpmeta>",
      ),
    );
  }
  if (options.fragmented) parts.push(box("moof", box("mfhd", u32(0, 1))));
  return Buffer.concat(parts);
}

describe("videoLocationPatches", () => {
  it.each(["loci-moov-first.mp4", "xyz-moov-last.mov", "apple-keys.mov"])(
    "removes every location and device tag from %s and keeps its length",
    async (name) => {
      const before = fixture(name);
      expect(leaks(before).length).toBeGreaterThan(0);

      const { after, report } = await strip(before);

      expect(after.length).toBe(before.length);
      expect(leaks(after)).toEqual([]);
      expect(report.blankedBoxes).toContain("moov/udta");
    },
  );

  it("leaves the media bytes of a real file untouched", async () => {
    const before = fixture("xyz-moov-last.mov");
    const { after } = await strip(before);
    const mdat = before.indexOf("mdat") - 4;
    const mdatSize = before.readUInt32BE(mdat);
    expect(
      after
        .subarray(mdat, mdat + mdatSize)
        .equals(before.subarray(mdat, mdat + mdatSize)),
    ).toBe(true);
  });

  it("answers patches in order that never overlap or reach past the file", async () => {
    const input = phoneLikeFile({ xmp: true });
    const { patches } = await videoLocationPatches(bytesOf(input));
    expect(patches.length).toBeGreaterThan(2);
    let at = 0;
    for (const patch of patches) {
      expect(patch.start).toBeGreaterThanOrEqual(at);
      expect(patch.end).toBeGreaterThan(patch.start);
      if (patch.bytes)
        expect(patch.bytes.byteLength).toBe(patch.end - patch.start);
      at = patch.end;
    }
    expect(at).toBeLessThanOrEqual(input.length);
  });

  it("never changes the bytes a host answered with", async () => {
    const input = phoneLikeFile({ xmp: true });
    const before = Buffer.from(input);
    // A host that answers views of one buffer it keeps.
    await videoLocationPatches({
      size: input.byteLength,
      read: async (start, end) => input.subarray(start, end),
    });
    expect(input.equals(before)).toBe(true);
  });

  it("blanks Apple's moov/meta and zeroes a timed metadata track's samples in mdat", async () => {
    const input = phoneLikeFile();
    const { after, report } = await strip(input);

    expect(after.length).toBe(input.length);
    expect(report.blankedBoxes).toContain("moov/meta");
    expect(report.blankedTracks).toBe(1);
    expect(report.zeroedBytes).toBe(GPS.length);
    expect(after.includes(GPS)).toBe(false);
    expect(after.includes(Buffer.from("ISO6709"))).toBe(false);
    // The video sample and its track are kept.
    expect(after.includes(VIDEO)).toBe(true);
    expect(after.includes(Buffer.from("avc1"))).toBe(true);
  });

  it("blanks an XMP uuid box outside moov without reading it into moov", async () => {
    const { after, report } = await strip(phoneLikeFile({ xmp: true }));
    expect(report.blankedBoxes).toContain("uuid");
    expect(after.includes(Buffer.from("GPSLatitude"))).toBe(false);
  });

  it("refuses a fragmented file with a metadata track rather than guess where its samples are", async () => {
    await expect(
      videoLocationPatches(bytesOf(phoneLikeFile({ fragmented: true }))),
    ).rejects.toBeInstanceOf(VideoPrepareError);
  });

  it("refuses a file with no moov", async () => {
    const file = Buffer.concat([
      box("ftyp", "isom", u32(0)),
      box("mdat", VIDEO),
    ]);
    await expect(videoLocationPatches(bytesOf(file))).rejects.toThrow(
      /no moov/,
    );
  });

  it("refuses a file whose box sizes run past its end", async () => {
    const file = Buffer.concat([
      box("ftyp", "isom", u32(0)),
      u32(9999),
      Buffer.from("moov"),
    ]);
    await expect(videoLocationPatches(bytesOf(file))).rejects.toBeInstanceOf(
      VideoPrepareError,
    );
  });

  it("refuses when a location string survives somewhere the walker doesn't blank", async () => {
    const hidden = box(
      "moov",
      box("mvhd", Buffer.alloc(100)),
      box(
        "trak",
        box(
          "mdia",
          hdlr("vide"),
          box("udta", box("\u00a9xyz", "+40.7306-073.9352/")),
        ),
      ),
    );
    const file = Buffer.concat([box("ftyp", "isom", u32(0)), hidden]);
    // udta under mdia isn't a place players read; the after-patch check still catches it.
    await expect(videoLocationPatches(bytesOf(file))).rejects.toThrow(
      /still names/,
    );
  });

  it.each([
    ["a drone's caption track", "text", "tx3g"],
    ["a subtitle track", "sbtl", "tx3g"],
    ["a timecode track", "tmcd", "tmcd"],
  ] as const)(
    "zeroes %s, as every track but picture and sound",
    async (_name, handler, format) => {
      const input = phoneLikeFile({ gpsTrack: [handler, format] });
      const { after, report } = await strip(input);
      expect(report.blankedTracks).toBe(1);
      expect(after.includes(GPS)).toBe(false);
      expect(after.includes(VIDEO)).toBe(true);
    },
  );

  it("blanks a vendor box at the top level, such as a dashcam's GPS index", async () => {
    const gps = box("gps ", u32(0, 1), "+40.7306-073.9352");
    const { after, report } = await strip(phoneLikeFile({ topLevel: gps }));
    expect(report.blankedBoxes).toContain("gps ");
    expect(after.includes(Buffer.from("40.7306"))).toBe(false);
  });

  it("refuses a compressed movie it can't read", async () => {
    const file = Buffer.concat([
      box("ftyp", "qt  ", u32(0)),
      box("moov", box("cmov", Buffer.alloc(16))),
    ]);
    await expect(videoLocationPatches(bytesOf(file))).rejects.toThrow(
      /compressed/,
    );
  });

  it("refuses a host that answers fewer bytes than it was asked for", async () => {
    const input = fixture("xyz-moov-last.mov");
    const short: VideoBytes = {
      size: input.byteLength,
      read: async (start, end) => input.slice(start, Math.max(start, end - 1)),
    };
    await expect(videoLocationPatches(short)).rejects.toThrow(/short read/);
    await expect(assertNoLocationText(short)).rejects.toThrow(/short read/);
  });
});

describe("videoPatchWrites", () => {
  it("gives a caller bytes to write at offsets, and the file comes out clean", async () => {
    // A metadata track's sample over 2 MB, so its zeros come in pieces.
    const sample = Buffer.alloc(2 * 1024 * 1024 + 300, "GPS+40.7306 ");
    const input = phoneLikeFile({ gpsSample: sample, xmp: true });
    const { patches } = await videoLocationPatches(bytesOf(input));
    const writes = videoPatchWrites(patches);

    let at = 0;
    for (const write of writes) {
      expect(write.offset).toBeGreaterThanOrEqual(at);
      expect(write.bytes.byteLength).toBeGreaterThan(0);
      at = write.offset + write.bytes.byteLength;
    }
    expect(
      writes.filter((w) => w.bytes.byteLength === 1024 * 1024).length,
    ).toBe(2);
    const after = Buffer.from(input);
    for (const write of writes) after.set(write.bytes, write.offset);
    expect(after.length).toBe(input.length);
    expect(after.includes(Buffer.from("40.7306"))).toBe(false);
    expect(after.includes(VIDEO)).toBe(true);
    await expect(assertNoLocationText(bytesOf(after))).resolves.toBeUndefined();
  });

  it("splits a zeroed range into pieces of at most 1 MB and sorts what it is given", () => {
    const head = new Uint8Array([1, 2, 3, 4]);
    const writes = videoPatchWrites([
      { start: 100, end: 100 + 2 * 1024 * 1024 + 5 },
      { start: 10, end: 14, bytes: head },
    ]);
    expect(writes.map((w) => [w.offset, w.bytes.byteLength])).toEqual([
      [10, 4],
      [100, 1024 * 1024],
      [100 + 1024 * 1024, 1024 * 1024],
      [100 + 2 * 1024 * 1024, 5],
    ]);
    expect(writes[0]!.bytes).toBe(head);
    expect(writes.slice(1).every((w) => w.bytes.every((b) => b === 0))).toBe(
      true,
    );
  });
});

describe("sniffVideoContainer", () => {
  it("knows a MOV by its bytes", async () => {
    expect(
      await sniffVideoContainer(bytesOf(fixture("xyz-moov-last.mov"))),
    ).toBe("isobmff");
  });

  it("knows a WebM by its EBML magic, and nothing else", async () => {
    expect(
      await sniffVideoContainer(
        bytesOf(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81])),
      ),
    ).toBe("webm");
    expect(
      await sniffVideoContainer(bytesOf(Buffer.from("not a video at all"))),
    ).toBeNull();
    expect(await sniffVideoContainer(bytesOf(Buffer.alloc(0)))).toBeNull();
  });
});

describe("assertNoLocationText", () => {
  it("refuses a WebM converted with its phone's location tag", async () => {
    const webm = Buffer.concat([
      Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
      Buffer.alloc(5_000_000),
      Buffer.from("\x45\xa3\x88LOCATION\x44\x87+40.7306-073.9352/", "latin1"),
    ]);
    await expect(assertNoLocationText(bytesOf(webm))).rejects.toThrow(
      /LOCATION/,
    );
  });

  it("finds a marker that straddles two read chunks", async () => {
    const at = 4 * 1024 * 1024 - 3;
    const bytes = Buffer.alloc(at + 20);
    bytes.write("ISO6709", at, "latin1");
    await expect(assertNoLocationText(bytesOf(bytes))).rejects.toThrow(
      /ISO6709/,
    );
  });

  it("passes a browser recording with no tags", async () => {
    await expect(
      assertNoLocationText(bytesOf(Buffer.alloc(1_000_000, 7))),
    ).resolves.toBeUndefined();
  });

  it("asks the host's own search for the markers instead of reading the file", async () => {
    const read = vi.fn<VideoBytes["read"]>();
    const find = vi.fn<NonNullable<VideoBytes["find"]>>(async () => null);
    await expect(
      assertNoLocationText({ size: 50_000_000, read, find }),
    ).resolves.toBeUndefined();
    expect(find).toHaveBeenCalledWith(VIDEO_LOCATION_TEXT);
    expect(read).not.toHaveBeenCalled();

    find.mockResolvedValue("GPSLatitude");
    await expect(
      assertNoLocationText({ size: 50_000_000, read, find }),
    ).rejects.toThrow(/still names GPSLatitude/);
  });
});

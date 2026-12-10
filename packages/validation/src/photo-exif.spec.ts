import { describe, expect, it } from "vitest";
import {
  captureDateFromExifRecord,
  captureDateOf,
  captureDateToDate,
  exifPayload,
  isCaptureDate,
  jpegExif,
  jpegWithExif,
  minimalTiff,
  readExif,
} from "./photo-exif";

const seg = (marker: number, payload: number[]) => [
  0xff,
  marker,
  ((payload.length + 2) >> 8) & 0xff,
  (payload.length + 2) & 0xff,
  ...payload,
];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
const JFIF = seg(0xe0, [...ascii("JFIF\0"), 1, 1, 0, 0, 1, 0, 1, 0, 0]);
const DQT = seg(0xdb, [0, ...new Array(64).fill(1)]);
const SOS = seg(0xda, [1, 1, 0, 0, 0x3f, 0]);
const SCAN_AND_END = [0x12, 0x34, 0xff, 0xd9];
const jpeg = (...middle: number[][]) =>
  Uint8Array.from([0xff, 0xd8, ...middle.flat(), ...SOS, ...SCAN_AND_END]);

const TAKEN = { dateTime: "2025:06:01 14:30:05", offset: "+02:00", subSec: "42" };

describe("minimalTiff and readExif", () => {
  it("round-trips the orientation and the capture time", () => {
    expect(readExif(minimalTiff(6, TAKEN))).toEqual({
      orientation: 6,
      taken: TAKEN,
      identifies: false,
    });
  });

  it("writes the orientation alone when there is no date", () => {
    expect(readExif(minimalTiff(3))).toEqual({
      orientation: 3,
      taken: null,
      identifies: false,
    });
    expect(minimalTiff(3)).toHaveLength(26);
  });

  it("leaves out a date that isn't in EXIF's shape", () => {
    const tiff = minimalTiff(1, { dateTime: "next tuesday at noon" });
    expect(readExif(tiff).taken).toBeNull();
    expect(tiff).toHaveLength(26);
  });

  it("counts an unreadable block as identifying", () => {
    expect(readExif(Uint8Array.from([1, 2, 3])).identifies).toBe(true);
  });
});

describe("isCaptureDate", () => {
  it("takes EXIF's shapes only", () => {
    expect(isCaptureDate(TAKEN)).toBe(true);
    expect(isCaptureDate({ dateTime: "0000:00:00 00:00:00" })).toBe(false);
    expect(isCaptureDate({ dateTime: TAKEN.dateTime, offset: "Z" })).toBe(false);
    expect(isCaptureDate({ dateTime: TAKEN.dateTime, subSec: "4a" })).toBe(false);
  });
});

describe("jpegWithExif", () => {
  it("puts the block after JFIF and reads back what it wrote", () => {
    const out = jpegWithExif(jpeg(JFIF, DQT), 1, TAKEN)!;
    expect(Array.from(out.subarray(2, 2 + JFIF.length))).toEqual(JFIF);
    expect(out[2 + JFIF.length + 1]).toBe(0xe1);
    expect(jpegExif(out)).toEqual({
      orientation: 1,
      taken: TAKEN,
      identifies: false,
    });
    // The rest is copied as it was.
    expect(Array.from(out.subarray(out.length - SCAN_AND_END.length))).toEqual(
      SCAN_AND_END,
    );
  });

  it("replaces an EXIF block already there", () => {
    const old = seg(0xe1, Array.from(exifPayload(8)));
    const out = jpegWithExif(jpeg(JFIF, old, DQT), 1, TAKEN)!;
    expect(jpegExif(out)?.orientation).toBe(1);
    expect(jpegExif(out)?.taken).toEqual(TAKEN);
    expect(out.length).toBe(
      jpeg(JFIF, DQT).length + 4 + exifPayload(1, TAKEN).length,
    );
  });

  it("works on a JPEG with no JFIF header", () => {
    const out = jpegWithExif(jpeg(DQT), 1, TAKEN)!;
    expect(out[3]).toBe(0xe1);
    expect(jpegExif(out)?.taken).toEqual(TAKEN);
  });

  it("returns null for bytes that aren't a JPEG", () => {
    expect(jpegWithExif(Uint8Array.from(ascii("%PDF-1.7")), 1, TAKEN)).toBeNull();
    expect(jpegExif(Uint8Array.from([0xff, 0xd8, 0x00]))).toBeNull();
  });

  it("reports no EXIF on a JPEG without one", () => {
    expect(jpegExif(jpeg(JFIF, DQT))).toBeNull();
  });
});

describe("captureDateOf", () => {
  it("writes the device's wall clock and offset", () => {
    const date = new Date(2025, 0, 2, 3, 4, 5);
    const taken = captureDateOf(date);
    expect(taken.dateTime).toBe("2025:01:02 03:04:05");
    expect(isCaptureDate(taken)).toBe(true);
  });
});

describe("captureDateFromExifRecord", () => {
  it("reads iOS's nested {Exif} and Android's flat tags", () => {
    expect(
      captureDateFromExifRecord({
        "{Exif}": {
          DateTimeOriginal: TAKEN.dateTime,
          OffsetTimeOriginal: "+02:00",
          SubsecTimeOriginal: "42",
        },
      }),
    ).toEqual(TAKEN);
    expect(
      captureDateFromExifRecord({ DateTimeOriginal: TAKEN.dateTime }),
    ).toEqual({ dateTime: TAKEN.dateTime });
  });

  it("returns null without a usable date", () => {
    expect(captureDateFromExifRecord(null)).toBeNull();
    expect(captureDateFromExifRecord({ DateTimeOriginal: 5 })).toBeNull();
    expect(captureDateFromExifRecord({ DateTimeOriginal: "soon" })).toBeNull();
  });
});

describe("captureDateToDate", () => {
  it("reads the offset where there is one, else the device's zone", () => {
    expect(captureDateToDate(TAKEN)?.toISOString()).toBe(
      "2025-06-01T12:30:05.420Z",
    );
    expect(
      captureDateToDate({ dateTime: "2025:01:02 03:04:05" })?.getTime(),
    ).toBe(new Date(2025, 0, 2, 3, 4, 5).getTime());
    expect(captureDateToDate({ dateTime: "soon" })).toBeNull();
  });

  it("round-trips captureDateOf", () => {
    const date = new Date(2024, 11, 31, 23, 59, 59);
    expect(captureDateToDate(captureDateOf(date))?.getTime()).toBe(
      date.getTime(),
    );
  });
});

describe("edge cases found in review", () => {
  it("refuses a date with a field out of range", () => {
    expect(isCaptureDate({ dateTime: "2025:13:45 14:30:05" })).toBe(false);
    expect(isCaptureDate({ dateTime: "2025:02:29 10:00:00" })).toBe(false);
    expect(isCaptureDate({ dateTime: "2024:02:29 10:00:00" })).toBe(true);
    expect(isCaptureDate({ dateTime: "2025:06:01 24:00:00" })).toBe(false);
  });

  it("keeps a fraction just under a second in its second", () => {
    expect(
      captureDateToDate({ ...TAKEN, subSec: "9996" })?.toISOString(),
    ).toBe("2025-06-01T12:30:05.999Z");
  });

  it("reads EXIF from a head cut off inside a long header", () => {
    const exif = seg(0xe1, Array.from(exifPayload(1, TAKEN)));
    const icc = seg(0xe2, [...ascii("ICC_PROFILE\0"), ...new Array(60_000).fill(7)]);
    const whole = jpeg(JFIF, exif, icc, icc, icc, DQT);
    expect(jpegExif(whole.subarray(0, 128 * 1024))?.taken).toEqual(TAKEN);
  });
});

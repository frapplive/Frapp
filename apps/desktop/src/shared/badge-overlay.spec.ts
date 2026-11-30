import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { badgeCountPng, badgeDescription, badgeLabel, withUnreadDot } from "./badge-overlay";

describe("badgeDescription", () => {
  it("says how many are unread, and nothing at zero", () => {
    expect(badgeDescription(0)).toBeNull();
    expect(badgeDescription(1)).toBe("1 unread notification");
    expect(badgeDescription(12)).toBe("12 unread notifications");
  });
});

function pixelsOf(png: Buffer): (x: number, y: number) => number[] {
  const idatLength = png.readUInt32BE(33);
  expect(png.toString("ascii", 37, 41)).toBe("IDAT");
  const rows = inflateSync(png.subarray(41, 41 + idatLength));
  return (x, y) => [...rows.subarray(y * 129 + 1 + x * 4, y * 129 + 5 + x * 4)];
}

describe("badgeCountPng", () => {
  it("is a 32px RGBA PNG: a red disc, clear in the corners", () => {
    const png = badgeCountPng(1);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    expect(png.readUInt32BE(16)).toBe(32);
    expect(png.readUInt32BE(20)).toBe(32);

    const pixel = pixelsOf(png);
    // Left of the 1's stem, inside the disc.
    expect(pixel(4, 16)).toEqual([0xe5, 0x48, 0x4d, 255]);
    expect(pixel(0, 0)[3]).toBe(0);
    expect(pixel(31, 31)[3]).toBe(0);
    expect(png.toString("ascii", png.length - 8, png.length - 4)).toBe("IEND");
  });

  it("draws the count in white, and a different picture for each count", () => {
    // The stem of a 1 runs down the middle.
    expect(pixelsOf(badgeCountPng(1))(16, 16)).toEqual([255, 255, 255, 255]);
    const pictures = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => badgeCountPng(n).toString("base64")));
    expect(pictures.size).toBe(10);
  });

  it("stops at 9+, which two digits at 16px can't beat", () => {
    expect(badgeLabel(1)).toBe("1");
    expect(badgeLabel(9)).toBe("9");
    expect(badgeLabel(10)).toBe("9+");
    expect(badgeLabel(4000)).toBe("9+");
    expect(badgeCountPng(10)).toEqual(badgeCountPng(250));
  });
});

describe("withUnreadDot", () => {
  it("puts a red dot in the bottom right of a copy, and leaves the rest alone", () => {
    const icon = Buffer.alloc(32 * 32 * 4, 0x80);
    const dotted = withUnreadDot(icon, 32);
    const pixel = (x: number, y: number) => [...dotted.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
    // Blue, green, red, alpha: the order `nativeImage.toBitmap` uses.
    expect(pixel(24, 24)).toEqual([0x4d, 0x48, 0xe5, 255]);
    expect(pixel(2, 2)).toEqual([0x80, 0x80, 0x80, 0x80]);
    expect(icon.every((byte) => byte === 0x80)).toBe(true);
  });
});

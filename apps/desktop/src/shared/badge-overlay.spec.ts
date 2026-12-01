import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { badgeLabel, markDescription, markPng, unreadMark, withUnreadDot } from "./badge-overlay";

describe("unreadMark", () => {
  it("lets the count win, then new messages, then nothing", () => {
    expect(unreadMark(3, true)).toEqual({ kind: "addressed", count: 3 });
    expect(unreadMark(0, true)).toEqual({ kind: "messages" });
    expect(unreadMark(0, false)).toEqual({ kind: "none" });
  });
});

describe("markDescription", () => {
  it("says which mark it is, and nothing for none", () => {
    expect(markDescription({ kind: "none" })).toBeNull();
    expect(markDescription({ kind: "messages" })).toBe("New messages");
    expect(markDescription({ kind: "addressed", count: 1 })).toBe("1 unread notification");
    expect(markDescription({ kind: "addressed", count: 12 })).toBe("12 unread notifications");
  });
});

function pixelsOf(png: Buffer): (x: number, y: number) => number[] {
  const idatLength = png.readUInt32BE(33);
  expect(png.toString("ascii", 37, 41)).toBe("IDAT");
  const rows = inflateSync(png.subarray(41, 41 + idatLength));
  return (x, y) => [...rows.subarray(y * 129 + 1 + x * 4, y * 129 + 5 + x * 4)];
}

const addressed = (count: number): Buffer => markPng({ kind: "addressed", count })!;

describe("markPng", () => {
  it("draws nothing for no mark", () => {
    expect(markPng({ kind: "none" })).toBeNull();
  });

  it("is a 32px RGBA PNG: a gold speech bubble with its tail down and left, clear around it", () => {
    const png = addressed(1);
    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    expect(png.toString("ascii", 12, 16)).toBe("IHDR");
    expect(png.readUInt32BE(16)).toBe(32);
    expect(png.readUInt32BE(20)).toBe(32);

    const pixel = pixelsOf(png);
    // Inside the body, left of the 1.
    expect(pixel(5, 12)).toEqual([0xdd, 0xb8, 0x44, 255]);
    // The tail, under the body's left.
    expect(pixel(8, 25)).toEqual([0xdd, 0xb8, 0x44, 255]);
    // Under the body's right there is no tail.
    expect(pixel(26, 28)[3]).toBe(0);
    expect(pixel(31, 31)[3]).toBe(0);
    expect(png.toString("ascii", png.length - 8, png.length - 4)).toBe("IEND");
  });

  it("writes the count in the icon's dark, and a different picture for each count", () => {
    // The stem of a 1 runs down the middle of the body.
    expect(pixelsOf(addressed(1))(16, 12)).toEqual([0x1b, 0x1b, 0x1b, 255]);
    const pictures = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => addressed(n).toString("base64")));
    expect(pictures.size).toBe(10);
  });

  it("stops at 9+, which two digits at 16px can't beat", () => {
    expect(badgeLabel(1)).toBe("1");
    expect(badgeLabel(9)).toBe("9");
    expect(badgeLabel(10)).toBe("9+");
    expect(badgeLabel(4000)).toBe("9+");
    expect(addressed(10)).toEqual(addressed(250));
  });

  it("draws new messages as a cream bubble with three dots", () => {
    const pixel = pixelsOf(markPng({ kind: "messages" })!);
    expect(pixel(5, 6)).toEqual([0xf4, 0xea, 0xcd, 255]);
    for (const x of [9, 16, 23]) expect(pixel(x, 12)).toEqual([0x1b, 0x1b, 0x1b, 255]);
    expect(pixel(12, 12)).toEqual([0xf4, 0xea, 0xcd, 255]);
  });
});

describe("withUnreadDot", () => {
  it("puts a gold dot in the bottom right of a copy, and leaves the rest alone", () => {
    const icon = Buffer.alloc(32 * 32 * 4, 0x80);
    const dotted = withUnreadDot(icon, 32, "addressed");
    const pixel = (x: number, y: number) => [...dotted.subarray((y * 32 + x) * 4, (y * 32 + x) * 4 + 4)];
    // Blue, green, red, alpha: the order `nativeImage.toBitmap` uses.
    expect(pixel(24, 24)).toEqual([0x44, 0xb8, 0xdd, 255]);
    const quiet = withUnreadDot(icon, 32, "messages");
    expect([...quiet.subarray((24 * 32 + 24) * 4, (24 * 32 + 24) * 4 + 4)]).toEqual([0xcd, 0xea, 0xf4, 255]);
    expect(pixel(2, 2)).toEqual([0x80, 0x80, 0x80, 0x80]);
    expect(icon.every((byte) => byte === 0x80)).toBe(true);
  });
});

import jsQR from "jsqr";
import { describe, expect, it } from "vitest";
import { drawQr, QR_QUIET_SQUARES, type QrDrawing } from "./qr";

const LINK = "https://app.example.com/f/94vqd4wd9a";
/** The longest a code's link gets: the longest label there is. */
const LONG = `${LINK}?src=${"quad-table-".repeat(5)}north`;
/** Squares are this many pixels across in the picture a camera is given. */
const PIXELS = 6;

/** Each loop of the path, as its corners. */
function loops(path: string): [number, number][][] {
  return path
    .split("M")
    .slice(1)
    .map((loop) => {
      const [start, ...lines] = loop.replace("Z", "").split(/(?=[HV])/);
      const corners = [start!.split(" ").map(Number) as [number, number]];
      for (const line of lines) {
        const [x, y] = corners.at(-1)!;
        const to = Number(line.slice(1));
        corners.push(line[0] === "H" ? [to, y] : [x, to]);
      }
      return corners;
    });
}

/** How many times the path winds round a point: 0 is outside it. */
function winding(path: string, x: number, y: number): number {
  let turns = 0;
  for (const corners of loops(path)) {
    for (let i = 0; i < corners.length; i += 1) {
      const [x1, y1] = corners[i]!;
      const [x2, y2] = corners[(i + 1) % corners.length]!;
      if (x1 !== x2 || x1 < x) continue;
      if (y1 < y && y2 > y) turns += 1;
      if (y2 < y && y1 > y) turns -= 1;
    }
  }
  return turns;
}

/** What a camera reads off the drawing, a mark over its middle and all. */
function scan({ side, path, hole }: QrDrawing): string | null {
  const across = side + QR_QUIET_SQUARES * 2;
  const pixels = new Uint8ClampedArray((across * PIXELS) ** 2 * 4).fill(255);
  for (let row = 0; row < side; row += 1) {
    for (let column = 0; column < side; column += 1) {
      const inHole = (at: number) =>
        hole !== null && at >= hole.at && at < hole.at + hole.size;
      // A dark mark is the hardest one to read past.
      const mark = inHole(row) && inHole(column);
      if (!mark && winding(path, column + 0.5, row + 0.5) === 0) continue;
      for (let y = 0; y < PIXELS; y += 1) {
        for (let x = 0; x < PIXELS; x += 1) {
          const at =
            (((row + QR_QUIET_SQUARES) * PIXELS + y) * across * PIXELS +
              (column + QR_QUIET_SQUARES) * PIXELS +
              x) *
            4;
          pixels.fill(0, at, at + 3);
        }
      }
    }
  }
  return jsQR(pixels, across * PIXELS, across * PIXELS)?.data ?? null;
}

describe("a QR code's drawing", () => {
  it.each([
    ["a form's link", LINK],
    ["the longest link", LONG],
  ])("scans with a mark over its middle: %s", (_, link) => {
    expect(scan(drawQr(link, { mark: true }))).toBe(link);
  });

  it("scans with none, and leaves nothing out for one", () => {
    const plain = drawQr(LINK, { mark: false });
    expect(plain.hole).toBeNull();
    expect(scan(plain)).toBe(LINK);
  });

  it("leaves a square in the very middle for the mark, and draws nothing in it", () => {
    const { side, path, hole } = drawQr(LINK, { mark: true });
    expect(hole!.at * 2 + hole!.size).toBe(side);
    expect(hole!.size / side).toBeLessThan(0.31);
    for (let at = hole!.at; at < hole!.at + hole!.size; at += 1)
      expect(winding(path, at + 0.5, side / 2)).toBe(0);
  });

  it("fills the same under either rule: no point is wound round twice", () => {
    const { side, path } = drawQr(LINK, { mark: true });
    for (let row = 0; row < side; row += 1)
      for (let column = 0; column < side; column += 1)
        expect([0, 1]).toContain(winding(path, column + 0.5, row + 0.5));
  });
});

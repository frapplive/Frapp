import { create } from "qrcode";

/**
 * A QR code as one drawing, in its own squares: `side` across, `path` its dark
 * parts. The apps, the printed page and the check-in screens all draw this, so
 * a code looks and scans the same everywhere.
 */
export interface QrDrawing {
  side: number;
  /** The white a camera needs round it. */
  quiet: number;
  /**
   * SVG path data round the dark squares, holes wound the other way, so it
   * fills right under either fill rule and leaves no seams between squares.
   */
  path: string;
  /**
   * Where a mark goes, in the middle: `at` from the top and the left, `size`
   * across, its `corner` rounded. Null for a code with none.
   */
  mark: { at: number; size: number; corner: number } | null;
}

/** The white round a code, in its own squares: what every scanner asks for. */
const QUIET = 4;
/** The white between a mark and the squares round it, and the mark's corner. */
const MARK_EDGE = 0.8;
const MARK_CORNER = 0.24;

/** How far across the middle a mark may cover and the code still scan. */
const HOLE_SHARE = 0.3;

/**
 * Draws the code for `value`. With a mark in the middle it carries the most
 * error correction there is, which is what reads the squares the mark covers.
 */
export function drawQr(value: string, { mark }: { mark: boolean }): QrDrawing {
  const { modules } = create(value, { errorCorrectionLevel: mark ? "H" : "M" });
  const side = modules.size;
  // A code is an odd number of squares across, so an odd hole centers.
  const size = 2 * Math.floor((side * HOLE_SHARE) / 2) + 1;
  const hole = mark ? { at: (side - size) / 2, size } : null;
  const covered = (at: number) =>
    hole !== null && at >= hole.at && at < hole.at + hole.size;
  const dark = (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x < side &&
    y < side &&
    !(covered(x) && covered(y)) &&
    modules.get(y, x) === 1;
  const across = size - MARK_EDGE * 2;
  return {
    side,
    quiet: QUIET,
    path: outline(side, dark),
    mark: hole && {
      at: hole.at + MARK_EDGE,
      size: across,
      corner: across * MARK_CORNER,
    },
  };
}

type Corner = readonly [x: number, y: number];

/** Every edge between dark and light, dark on its right, walked into loops. */
function outline(side: number, dark: (x: number, y: number) => boolean) {
  const from = new Map<number, Corner[]>();
  const key = ([x, y]: Corner) => y * (side + 1) + x;
  const edge = (start: Corner, end: Corner) => {
    const ends = from.get(key(start));
    if (ends) ends.push(end);
    else from.set(key(start), [end]);
  };
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      if (!dark(x, y)) continue;
      if (!dark(x, y - 1)) edge([x, y], [x + 1, y]);
      if (!dark(x + 1, y)) edge([x + 1, y], [x + 1, y + 1]);
      if (!dark(x, y + 1)) edge([x + 1, y + 1], [x, y + 1]);
      if (!dark(x - 1, y)) edge([x, y + 1], [x, y]);
    }
  }
  let path = "";
  for (const [start, ends] of from) {
    while (ends.length > 0) {
      const first: Corner = [
        start % (side + 1),
        Math.floor(start / (side + 1)),
      ];
      path += `M${first[0]} ${first[1]}`;
      let at = first;
      let next = ends.pop();
      while (next) {
        // A straight run is one line, however many squares it passes.
        const across = next[1] === at[1];
        let end: Corner = next;
        let after = from.get(key(end))?.pop();
        while (after && (after[1] === end[1]) === across) {
          end = after;
          after = from.get(key(end))?.pop();
        }
        path += across ? `H${end[0]}` : `V${end[1]}`;
        at = end;
        next = after;
      }
      path += "Z";
    }
  }
  return path;
}

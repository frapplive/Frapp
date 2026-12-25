import { paint, type Paint } from "../paint";
import {
  fade,
  group,
  halo,
  line,
  missing,
  rect,
  star,
  type Art,
  type EmptyArt,
} from "../shapes";

/** "HELLO" in strokes, so neither app needs a font for it. */
const HELLO =
  "M-27-29V-19.5M-20-29V-19.5M-27-24.3H-20M-9-29H-15V-19.5H-9M-15-24.3H-10M-4-29V-19.5H2M7-29V-19.5H13M18-24.25a4.5 4.75 0 1 0 9 0a4.5 4.75 0 1 0-9 0";
const tag = (
  x: number,
  y: number,
  turn: number,
  from: Paint,
  to: Paint,
  ...written: Art
) =>
  group(
    `translate(${x} ${y}) rotate(${turn})`,
    rect(-49, -32, 100, 70, { rx: 10, fill: paint.black, opacity: 0.35 }),
    rect(-50, -36, 100, 70, { rx: 10, fill: fade(from, to) }),
    rect(-45, -10, 90, 34, { rx: 3, fill: paint.paper }),
    line(HELLO, paint.white, 2.4),
    ...written,
  );

/** Hello, my name is. */
export const nametags: EmptyArt = {
  back: [
    halo(paint.teal),
    star(38, 40, 4),
    star(236, 32, 5),
    tag(
      84,
      78,
      -9,
      paint.tealL,
      paint.teal,
      line(
        "M-32 9C-26-8-20-4-23 6S-14 12-10 2-2-2-4 7 6 8 10 1 18 2 16 8 26 9 32 2",
        paint.ink,
        3,
      ),
    ),
    tag(196, 74, 7, paint.rustL, paint.rust),
  ],
  middle: [142, 133],
  piece: [
    group(
      "translate(142 134) rotate(-2)",
      rect(-52, -38, 104, 74, { rx: 12, fill: paint.pane }),
      missing(
        "M-40-36H40A10 10 0 0 1 50-26V24A10 10 0 0 1 40 34H-40A10 10 0 0 1-50 24V-26A10 10 0 0 1-40-36Z",
        0,
        0,
        13,
      ),
    ),
  ],
};

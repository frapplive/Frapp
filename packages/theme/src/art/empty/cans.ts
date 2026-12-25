import { paint, type Paint } from "../paint";
import {
  ellipse,
  fade,
  group,
  halo,
  line,
  missing,
  path,
  shade,
  star,
  type EmptyArt,
} from "../shapes";

const can = (
  x: number,
  y: number,
  turn: number,
  from: Paint,
  to: Paint,
  rim: Paint,
) =>
  group(
    `translate(${x} ${y}) rotate(${turn})`,
    path("M-22-26V26Q0 36 22 26V-26Z", { fill: fade(from, to, 1, 0) }),
    path("M-22-8Q0 2 22-8V12Q0 22-22 12Z", { fill: paint.paper }),
    path("M8-1.5Q16-3.5 22-8V12Q16 16 8 18Z", { fill: paint.paperS }),
    path("M-22-19Q0-9 22-19M-22 20Q0 30 22 20", {
      stroke: rim,
      strokeWidth: 1.8,
      opacity: 0.7,
    }),
    ellipse(0, -26, 22, 8, { fill: paint.paperS }),
    ellipse(0, -26, 17.5, 5.5, { fill: paint.ink }),
  );

/** Two cans and a string. */
export const cans: EmptyArt = {
  back: [
    halo(paint.teal),
    shade(66, 160, 34),
    line("M66 116C92 176 110 70 140 100S186 158 212 106", paint.lit, 2.5),
    can(64, 116, -12, paint.tealL, paint.teal, paint.tealD),
    line(
      "M97 64Q105 72 104 84M107 54Q118 66 117 84M36 66Q30 72 29 82",
      paint.tealP,
      3,
      { opacity: 0.75 },
    ),
    star(158, 52, 4),
    star(246, 56, 3),
  ],
  middle: [214, 103],
  piece: [
    group(
      "translate(214 104) rotate(12)",
      missing(
        "M-22-26V26Q0 36 22 26V-26A22 8 0 0 1-22-26A22 8 0 0 1 22-26",
        0,
        4,
      ),
    ),
  ],
};

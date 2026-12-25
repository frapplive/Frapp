import { paint } from "../paint";
import {
  circle,
  glow,
  halo,
  line,
  missing,
  path,
  type EmptyArt,
} from "../shapes";

/** Where each bulb hangs on the string. */
const BULBS = [
  [40, 55],
  [68, 68],
  [96, 75],
  [124, 76],
  [152, 73],
  [180, 66],
  [208, 56],
  [236, 44],
] as const;

/** String lights over an empty lawn. */
export const lights: EmptyArt = {
  back: [
    halo(paint.plum),
    path("M10 158Q140 140 270 158V180H10Z", { fill: paint.tealD }),
    path("M10 158Q140 140 270 158", { stroke: paint.teal, strokeWidth: 3 }),
    line("M22 160V36M258 160V28", paint.rust, 6),
    path("M22 40Q120 110 258 32", { stroke: paint.steel, strokeWidth: 2.2 }),
    BULBS.map(([x, y], i) => [
      circle(x, y + 8, 17, { fill: glow(paint.lit, 0.42) }),
      path(`M${x - 2.5} ${y - 1}h5v5h-5Z`, { fill: paint.steel }),
      path(`M${x} ${y + 3}c6 4 6 13 0 14-6-1-6-10 0-14Z`, {
        fill: i % 3 === 1 ? paint.rustP : paint.lit,
      }),
    ]),
    line("M54 168V146H84V168M54 146V126H84V146", paint.paperS, 3.5),
    line("M196 168V146H226V168M196 146V126H226V146", paint.paperS, 3.5),
  ],
  middle: [140, 134],
  piece: [
    missing(
      "M104 168V128L140 100 176 128V168ZM98 132 104 128M182 132 176 128",
      140,
      140,
      12,
    ),
  ],
};

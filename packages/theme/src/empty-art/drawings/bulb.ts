import { paint } from "../paint";
import {
  fade,
  halo,
  line,
  missing,
  path,
  rect,
  type EmptyArt,
} from "../shapes";

/** Where the light would reach, from the middle of the bulb. */
const RAYS = [
  [-72, 0],
  [-58, -38],
  [-58, 38],
  [72, 0],
  [58, -38],
  [58, 38],
  [0, 66],
  [-34, 60],
  [34, 60],
] as const;

/** A bulb nobody has switched on. */
export const bulb: EmptyArt = {
  back: [
    halo(paint.gold, 140, 88, 110, 88, 0.2),
    path("M140 4V34", { stroke: paint.steel, strokeWidth: 4 }),
    rect(124, 30, 32, 30, {
      rx: 5,
      fill: fade(paint.chromeL, paint.steel, 1, 0),
    }),
    path("M124 39H156M124 47H156", {
      stroke: paint.ink,
      strokeOpacity: 0.5,
      strokeWidth: 2.5,
    }),
  ],
  middle: [140, 107],
  piece: [
    missing(
      "M126 60C124 76 100 84 100 114A40 40 0 0 0 180 114C180 84 156 76 154 60Z",
      140,
      116,
      13,
    ),
  ],
  front: [
    line("M112 106A30 30 0 0 1 124 90", paint.white, 4, {
      strokeOpacity: 0.45,
    }),
    RAYS.map(([x, y]) =>
      line(`M${140 + x} ${112 + y}l${x * 0.2} ${y * 0.2}`, paint.gold, 4, {
        opacity: 0.65,
      }),
    ),
  ],
};

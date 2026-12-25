import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  halo,
  line,
  missing,
  path,
  rect,
  type EmptyArt,
} from "../shapes";

const jacket = `M-9-30Q0-24 9-30L24-23 33 16 22 20 18 2V40H-18V2L-22 20-33 16-24-23Z`;

/** A coat rack with one jacket. */
export const hooks: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.45),
    rect(26, 40, 228, 20, { rx: 6, fill: paint.rustD }),
    rect(26, 36, 228, 19, { rx: 6, fill: fade(paint.rustL, paint.rust) }),
    path("M34 42H246", { stroke: paint.rustP, strokeWidth: 1.5, opacity: 0.6 }),
    [62, 114, 166, 218].map((x) => [
      circle(x, 47, 5, { fill: paint.gold }),
      line(`M${x} 47V62q0 8 8 6`, paint.gold, 4),
    ]),
    group(
      "translate(62 106) scale(1.2)",
      path(jacket, { fill: fade(paint.plumL, paint.plum) }),
      path("M9-30 24-23 33 16 22 20 18 2V40H7V-26Z", {
        fill: paint.plumD,
        opacity: 0.4,
      }),
      path("M-33 16-24-23-15-27-18 2-22 20Z", { fill: paint.paper }),
      path("M33 16 24-23 15-27 18 2 22 20Z", { fill: paint.paperS }),
      path("M0-26V40", { stroke: paint.plumD, strokeWidth: 1.5 }),
      path("M-18 34H18V40H-18Z", { fill: paint.gold }),
      path("M-9-30Q0-24 9-30L6-19 0-24-6-19Z", { fill: paint.gold }),
      path("M-9-12l1.9 3.8 4.2.6-3 3 .7 4.2-3.8-2-3.8 2 .7-4.2-3-3 4.2-.6Z", {
        fill: paint.gold,
      }),
      circle(3, -8, 1.3, { fill: paint.lit }),
      circle(3, 4, 1.3, { fill: paint.lit }),
      circle(3, 16, 1.3, { fill: paint.lit }),
    ),
  ],
  middle: [166, 112],
  piece: [group("translate(166 106) scale(1.2)", missing(jacket, 0, 4, 10))],
};

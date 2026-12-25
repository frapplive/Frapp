import { paint } from "../paint";
import {
  fade,
  group,
  halo,
  line,
  missing,
  path,
  rect,
  shade,
  type EmptyArt,
} from "../shapes";

/** A gavel on its block. */
export const gavel: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.45),
    shade(108, 170, 78),
    path("M44 160H172V168a6 6 0 0 1-6 6H50a6 6 0 0 1-6-6Z", {
      fill: paint.rustD,
    }),
    path("M54 146H162L172 160H44Z", { fill: fade(paint.rustL, paint.rust) }),
    group(
      "translate(106 96) rotate(-28)",
      rect(18, -6, 112, 12, { rx: 6, fill: fade(paint.rustL, paint.rustD) }),
      path("M112-6H124a6 6 0 0 1 0 12H112Z", { fill: paint.gold }),
      rect(-20, -40, 40, 80, {
        rx: 6,
        fill: fade(paint.rustB, paint.rust, 1, 0),
      }),
      rect(-24, -42, 48, 15, {
        rx: 5,
        fill: fade(paint.rustP, paint.rust, 1, 0),
      }),
      rect(-24, 27, 48, 15, {
        rx: 5,
        fill: fade(paint.rustP, paint.rust, 1, 0),
      }),
      path("M-20-20H20M-20 20H20", { stroke: paint.gold, strokeWidth: 4 }),
    ),
    line("M50 62 38 50M70 46 66 30M36 84 20 80", paint.lit, 3.5, {
      opacity: 0.85,
    }),
  ],
  middle: [217, 125],
  piece: [
    group(
      "rotate(6 216 124)",
      missing("M190 88H230L244 102V162H190Z", 217, 126),
    ),
  ],
};

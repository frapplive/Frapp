import { paint } from "../paint";
import {
  ellipse,
  fade,
  group,
  line,
  moth,
  path,
  rect,
  type EmptyArt,
} from "../shapes";

/** A flashlight, finding nothing. */
export const flashlight: EmptyArt = {
  back: [
    path("M96 116 236 30Q270 92 246 164Z", {
      fill: fade([paint.lit, 0.6], [paint.lit, 0.04], 1, 0),
    }),
    ellipse(236, 98, 24, 62, { fill: paint.lit, opacity: 0.13 }),
    group(
      "translate(74 122) rotate(-8)",
      rect(-56, -14, 68, 28, { rx: 6, fill: fade(paint.steelL, paint.held) }),
      path("M8-14 32-24V24L8 14Z", { fill: fade(paint.rustL, paint.rust) }),
      ellipse(32, 0, 8, 24, { fill: paint.lit }),
      rect(-30, -18, 18, 7, { rx: 3, fill: paint.gold }),
      line("M-50-8H4", paint.white, 2.5, { strokeOpacity: 0.25 }),
    ),
    moth(206, 86, 1.1, -12),
    line("M166 126C178 118 182 104 192 96", paint.paperS, 1.8, {
      strokeDasharray: "1 6",
    }),
  ],
};

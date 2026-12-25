import { paint } from "../paint";
import {
  circle,
  fade,
  halo,
  line,
  path,
  rect,
  shade,
  star,
  type EmptyArt,
} from "../shapes";

/** A crystal ball. */
export const ball: EmptyArt = {
  back: [
    halo(paint.gold, 140, 96, 120, 90, 0.22),
    shade(140, 176, 62),
    path("M96 172 108 146H172L184 172Z", {
      fill: fade(paint.goldL, paint.goldR),
    }),
    rect(88, 168, 104, 9, { rx: 4.5, fill: paint.goldD }),
    circle(140, 92, 60, { fill: fade(paint.plumL, paint.plumD, 0.6, 1) }),
    circle(140, 92, 60, {
      stroke: paint.plumP,
      strokeOpacity: 0.5,
      strokeWidth: 2,
    }),
    path("M88 116Q112 96 140 112T194 104Q188 150 140 152 100 150 88 116Z", {
      fill: paint.teal,
      opacity: 0.6,
    }),
    line("M84 100Q116 82 146 98T198 88", paint.plumP, 5, { opacity: 0.5 }),
    line("M102 70A44 44 0 0 1 122 50", paint.white, 6, { opacity: 0.75 }),
    star(146, 88, 24, paint.lit, 1),
    star(172, 62, 8, paint.gold, 1),
    star(116, 116, 7, paint.gold, 1),
    star(56, 50, 5),
    star(226, 62, 6),
  ],
};

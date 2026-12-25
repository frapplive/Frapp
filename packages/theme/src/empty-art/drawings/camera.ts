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
  shade,
  star,
  type EmptyArt,
} from "../shapes";

/** A camera with film left in it. */
export const camera: EmptyArt = {
  back: [
    halo(paint.plum),
    shade(126, 166, 84),
    path("M78 58h34l6-14h30l6 14H78Z", { fill: paint.held }),
    rect(46, 58, 160, 104, { rx: 16, fill: paint.ink }),
    rect(46, 54, 160, 104, { rx: 16, fill: fade(paint.steelL, paint.held) }),
    path("M46 82H206V132H46Z", { fill: fade(paint.rustL, paint.rust) }),
    path("M46 82H206", { stroke: paint.rustP, strokeWidth: 1.5, opacity: 0.6 }),
    rect(62, 62, 26, 13, { rx: 4, fill: paint.lit }),
    rect(168, 62, 24, 12, { rx: 3, fill: paint.ink }),
    rect(58, 46, 22, 9, { rx: 3, fill: paint.rustL }),
    circle(126, 108, 40, { fill: paint.ink }),
    circle(126, 106, 37, { fill: fade(paint.chrome, paint.steel) }),
    circle(126, 106, 29, { fill: paint.ink }),
    circle(126, 106, 23, { fill: fade(paint.plumL, paint.plumD, 1, 1) }),
    circle(126, 106, 11, { fill: paint.ink }),
    line("M110 98A18 18 0 0 1 122 89", paint.white, 4, { opacity: 0.75 }),
    star(75, 30, 8, paint.lit, 0.95),
    star(52, 34, 3),
  ],
  middle: [236, 114],
  piece: [
    group("rotate(7 236 112)", missing("M210 82H262V146H210Z", 236, 114)),
  ],
};

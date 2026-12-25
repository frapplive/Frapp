import { paint } from "../paint";
import {
  circle,
  ellipse,
  fade,
  group,
  halo,
  line,
  path,
  rect,
  star,
  type EmptyArt,
} from "../shapes";

/** A doghouse, vacant. */
export const doghouse: EmptyArt = {
  back: [
    halo(paint.plum),
    line("M20 170Q140 160 260 170", paint.steel, 3),
    path("M84 96H180V170H84Z", { fill: fade(paint.rustL, paint.rust) }),
    path("M84 114H180M84 132H180M84 150H180", {
      stroke: paint.rustD,
      strokeOpacity: 0.5,
      strokeWidth: 1.5,
    }),
    path("M164 96H180V170H164Z", { fill: paint.rustD, opacity: 0.5 }),
    path("M72 102 132 44 192 102 180 108 132 62 84 108Z", {
      fill: paint.plumL,
    }),
    path("M84 106 132 60 180 106V96H84Z", { fill: paint.rustL }),
    path("M72 102 132 44 136 48 82 106Z", { fill: paint.plumP }),
    path("M108 170V138a24 24 0 0 1 48 0V170Z", { fill: paint.ink }),
    rect(112, 84, 40, 15, { rx: 3, fill: paint.paper }),
    line("M119 91.5H145", paint.paperD, 4),
    path("M200 154H244L238 170H206Z", { fill: fade(paint.tealL, paint.teal) }),
    ellipse(222, 154, 22, 5, { fill: paint.tealP }),
    ellipse(222, 154, 17, 3, { fill: paint.tealD }),
    group(
      "rotate(-24 50 160)",
      rect(38, 156, 26, 8, { rx: 4, fill: paint.paper }),
      circle(37, 156, 5, { fill: paint.paper }),
      circle(37, 164, 5, { fill: paint.paper }),
      circle(65, 156, 5, { fill: paint.paper }),
      circle(65, 164, 5, { fill: paint.paper }),
    ),
    star(222, 58, 4),
    star(50, 62, 3),
  ],
};

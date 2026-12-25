import { paint } from "../paint";
import { circle, fade, path, rect, type Art } from "../shapes";

/** A picture in its frame. */
export const frame: Art = [
  path(
    "M14 54a46 53 0 1 0 92 0a46 53 0 1 0 -92 0ZM22 54a38 45 0 1 0 76 0a38 45 0 1 0 -76 0Z",
    { fillRule: "evenodd", fill: fade(paint.goldL, paint.goldS, 0.6, 1) },
  ),
  path("M97 22A46 53 0 0 1 72 105Q99 91 100 56 100 36 97 22Z", {
    fill: paint.goldD,
    opacity: 0.5,
  }),
  circle(101.5, 61.7, 1.3, { fill: paint.goldD }),
  circle(97.4, 76.2, 1.3, { fill: paint.goldD }),
  circle(89.7, 88.6, 1.3, { fill: paint.goldD }),
  circle(79.1, 97.7, 1.3, { fill: paint.goldD }),
  circle(66.6, 102.4, 1.3, { fill: paint.goldD }),
  circle(53.4, 102.4, 1.3, { fill: paint.goldD }),
  circle(40.9, 97.7, 1.3, { fill: paint.goldD }),
  circle(30.3, 88.7, 1.3, { fill: paint.goldD }),
  circle(22.6, 76.2, 1.3, { fill: paint.goldD }),
  circle(18.5, 61.7, 1.3, { fill: paint.goldD }),
  circle(18.5, 46.3, 1.3, { fill: paint.goldD }),
  circle(22.6, 31.8, 1.3, { fill: paint.goldD }),
  circle(30.3, 19.4, 1.3, { fill: paint.goldD }),
  circle(40.9, 10.3, 1.3, { fill: paint.goldD }),
  circle(53.4, 5.6, 1.3, { fill: paint.goldD }),
  circle(66.6, 5.6, 1.3, { fill: paint.goldD }),
  circle(79.1, 10.3, 1.3, { fill: paint.goldD }),
  circle(89.7, 19.3, 1.3, { fill: paint.goldD }),
  circle(97.4, 31.8, 1.3, { fill: paint.goldD }),
  circle(101.5, 46.3, 1.3, { fill: paint.goldD }),
  path("M15.7 47A44.5 50.8 0 0 1 46 6", {
    stroke: paint.lit,
    strokeWidth: 2,
    strokeLinecap: "round",
  }),
  path(
    "M21.5 54a38.5 45.5 0 1 0 77 0a38.5 45.5 0 1 0 -77 0ZM30 54a30 37 0 1 0 60 0a30 37 0 1 0 -60 0Z",
    { fillRule: "evenodd", fill: fade(paint.paperM, paint.paper) },
  ),
  path(
    "M28.5 54a31.5 38.5 0 1 0 63 0a31.5 38.5 0 1 0 -63 0ZM30 54a30 37 0 1 0 60 0a30 37 0 1 0 -60 0Z",
    { fillRule: "evenodd", fill: paint.paperD },
  ),
  rect(30, 98, 60, 19, { rx: 4, fill: paint.goldD }),
  rect(32, 98, 56, 16, { rx: 2.5, fill: fade(paint.paper, paint.paperM) }),
];

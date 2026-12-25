import { paint } from "../paint";
import {
  circle,
  fade,
  halo,
  line,
  missing,
  path,
  star,
  type EmptyArt,
} from "../shapes";

/** A shelf with room on it. */
export const shelf: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.45),
    path("M28 146H252V156a4 4 0 0 1-4 4H32a4 4 0 0 1-4-4Z", {
      fill: fade(paint.rustL, paint.rust),
    }),
    path("M56 160V178L72 160ZM224 160V178L208 160Z", { fill: paint.rustD }),
    path("M50 146V134h34v12Z", { fill: paint.held }),
    path("M67 134V118", { stroke: paint.goldD, strokeWidth: 6 }),
    circle(67, 98, 20, { fill: fade(paint.goldL, paint.goldS, 1, 1) }),
    path(
      "M67 86l3.7 7.5 8.3 1.2-6 5.8 1.4 8.2-7.4-3.9-7.4 3.9 1.4-8.2-6-5.8 8.3-1.2Z",
      { fill: paint.goldD },
    ),
    path("M194 146V88h13v58ZM209 146V96h11v50Z", { fill: paint.tealL }),
    path("M222 146 214 98 224 96 233 146Z", { fill: paint.plumL }),
    path("M194 100h13M209 108h11", { stroke: paint.tealP, strokeWidth: 3 }),
    star(140, 44, 5),
    star(104, 48, 3),
    star(180, 54, 3),
  ],
  middle: [140, 108],
  piece: [
    missing(
      "M114 70H166V92C166 112 154 118 146 120V132H158V145H122V132H134V120C126 118 114 112 114 92Z",
      140,
      94,
      12,
    ),
    line(
      "M114 78H102C102 96 108 102 116 102M166 78H178C178 96 172 102 164 102",
      paint.gold,
      2,
      { strokeDasharray: "5 5" },
    ),
  ],
};

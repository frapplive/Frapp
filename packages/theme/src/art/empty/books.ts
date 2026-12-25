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
  type EmptyArt,
} from "../shapes";

/** A lamp over a stack of books. */
export const books: EmptyArt = {
  back: [
    halo(paint.plum),
    shade(140, 172, 104),
    path("M86 66 24 168H180L112 58Z", {
      fill: fade([paint.lit, 0.34], [paint.lit, 0]),
    }),
    line("M30 172H70", paint.steel, 8),
    line("M50 170 36 104 82 46", paint.steel, 5),
    circle(36, 104, 5, { fill: paint.gold }),
    path("M74 40 104 34 118 58 82 72Z", {
      fill: fade(paint.rustL, paint.rust),
    }),
    path("M82 72 118 58Q114 72 100 75 88 77 82 72Z", { fill: paint.lit }),
    rect(112, 150, 112, 22, { rx: 3, fill: paint.teal }),
    path("M116 154H220V168H116a7 7 0 0 1 0-14Z", { fill: paint.paper }),
    path("M118 159H220M118 163.5H220", {
      stroke: paint.paperS,
      strokeWidth: 1.5,
    }),
    rect(196, 150, 10, 22, { fill: paint.tealL }),
    rect(122, 126, 98, 24, { rx: 3, fill: fade(paint.rustL, paint.rust) }),
    path("M134 126V150M208 126V150", { stroke: paint.gold, strokeWidth: 3 }),
    line("M152 138H190", paint.rustP, 4),
    group(
      "rotate(-4 168 116)",
      rect(116, 104, 100, 21, { rx: 3, fill: paint.plumL }),
      path("M120 108H212V121H120a6 6 0 0 1 0-13Z", { fill: paint.paper }),
      path("M122 114.5H212", { stroke: paint.paperS, strokeWidth: 1.5 }),
    ),
  ],
  middle: [172, 79],
  piece: [group("rotate(5 172 78)", missing("M122 64H222V94H122Z", 172, 79))],
};

import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  line,
  path,
  rect,
  shade,
  type Art,
} from "../shapes";

/** A desk lamp over two books. */
export const lamp: Art = [
  shade(62, 110, 54, 4, 0.3),
  path("M40 47 36 108H117L87 29Z", {
    fill: fade([paint.gold, 0.8], [paint.gold, 0.12]),
  }),
  path("M8 108a16 8 0 0 1 32 0Z", { fill: fade(paint.tealP, paint.tealL) }),
  path("M27 100.5a16 8 0 0 1 13 7.5H29Z", { fill: paint.teal, opacity: 0.6 }),
  line("M24 102 14 62 42 26", paint.tealL, 5.5),
  line("M22.5 101 12.5 62.5 41 25", paint.tealP, 1.6),
  circle(14, 62, 5, { fill: paint.gold }),
  circle(14, 62, 1.8, { fill: paint.goldD }),
  group(
    "translate(58 24) rotate(-22)",
    path("M-22 15A22 7 0 0 0 22 15Z", { fill: paint.lit }),
    circle(0, 17, 6.5, { fill: paint.lit }),
    path("M-6-14H6V-20Q0-23-6-20Z", { fill: paint.gold }),
    path("M-9-14H9C20-9 25 3 26 15Q0 21-26 15C-25 3-20-9-9-14Z", {
      fill: fade(paint.tealP, paint.tealL),
    }),
    path("M4-14H9C20-9 25 3 26 15 20 16.5 16 17.2 12 17.5 13 4 10-8 4-14Z", {
      fill: paint.teal,
      opacity: 0.6,
    }),
  ),
  rect(50, 94, 62, 15, { rx: 2.5, fill: paint.plumL }),
  path("M54 97H108V106H54a4.5 4.5 0 0 1 0-9Z", { fill: paint.paper }),
  path("M55 101.5H108", { stroke: paint.paperS, strokeWidth: 1.5 }),
  rect(94, 94, 6, 15, { fill: paint.plumP }),
  rect(55, 79, 54, 15, { rx: 2.5, fill: fade(paint.rustL, paint.rust) }),
  path("M62 79V94M102 79V94", { stroke: paint.gold, strokeWidth: 2.5 }),
  path("M73 86.5H91", {
    stroke: paint.rustP,
    strokeWidth: 3,
    strokeLinecap: "round",
  }),
  path("M52 78C62 70 74 70 81 76 88 69 100 68 110 74L109 79H53Z", {
    fill: paint.paper,
  }),
  path("M81 76C88 69 100 68 110 74L109 79H81Z", { fill: paint.paperS }),
  path("M81 76C84 66 92 61 102 63 94 66 88 70 81 76Z", { fill: paint.paper }),
];

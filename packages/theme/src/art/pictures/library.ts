import { paint } from "../paint";
import { fade, group, line, path, rect, type Art } from "../shapes";

/** "19" in strokes, so neither app needs a font for it. */
const NINETEEN =
  "M-7.500-4.500L-4.500-7V7M8-3a4 4 0 1 0-8 0a4 4 0 1 0 8 0C8 2 6 5.500 3 7";

/** A meeting's ticket and a class's card: what Resources keeps. */
export const library: Art = [
  group(
    "translate(56 36) rotate(-8)",
    rect(-52, -19, 104, 42, { rx: 9, fill: paint.black, opacity: 0.4 }),
    rect(-52, -21, 104, 42, {
      rx: 9,
      fill: fade(paint.goldD, paint.mullion, 1, 0),
    }),
    path("M-43-21h25v42h-25a9 9 0 0 1-9-9v-24a9 9 0 0 1 9-9Z", {
      fill: fade(paint.goldL, paint.litD),
    }),
    group("translate(-35 0)", line(NINETEEN, paint.ink, 2.8)),
    rect(-6, -9, 46, 5.5, { rx: 2.7, fill: paint.paper }),
    rect(-6, 3, 32, 4.6, { rx: 2.3, fill: paint.paper, opacity: 0.55 }),
  ),
  group(
    "translate(78 88) rotate(6)",
    rect(-31, -23, 62, 51, { rx: 9, fill: paint.black, opacity: 0.4 }),
    rect(-31, -25, 62, 51, { rx: 9, fill: fade(paint.teal, paint.tealD) }),
    path("M-22-25h44a9 9 0 0 1 9 9v12h-62v-12a9 9 0 0 1 9-9Z", {
      fill: fade(paint.tealP, paint.tealB),
    }),
    rect(-22, 4, 38, 5.5, { rx: 2.7, fill: paint.paper }),
    rect(-22, 14, 22, 4.6, { rx: 2.3, fill: paint.paper, opacity: 0.55 }),
  ),
];

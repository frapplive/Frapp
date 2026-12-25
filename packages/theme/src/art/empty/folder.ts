import { paint } from "../paint";
import {
  fade,
  group,
  halo,
  line,
  missing,
  moth,
  path,
  rect,
  shade,
  type EmptyArt,
} from "../shapes";

/** An open folder. */
export const folder: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.42),
    shade(140, 168, 88),
    path("M58 58a8 8 0 0 1 8-8H112l12 14H214a8 8 0 0 1 8 8V160H58Z", {
      fill: paint.goldD,
    }),
  ],
  middle: [139, 77],
  piece: [
    group("rotate(-3 140 90)", missing("M92 34H188V120H92Z", 140, 52, 10)),
  ],
  front: [
    path(
      "M40 92a7 7 0 0 1 7-8H233a7 7 0 0 1 7 8L226 158a9 9 0 0 1-9 7H63a9 9 0 0 1-9-7Z",
      { fill: fade(paint.goldL, paint.goldM) },
    ),
    line("M47 87H233", paint.white, 2, { strokeOpacity: 0.5 }),
    rect(72, 134, 50, 14, { rx: 3, fill: paint.paper }),
    moth(232, 52, 0.8, -14),
  ],
};

import { paint } from "../paint";
import {
  fade,
  halo,
  line,
  moth,
  path,
  rect,
  shade,
  type EmptyArt,
} from "../shapes";

/** A box in the attic. */
export const box: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.42),
    shade(140, 170, 82),
    path("M70 84H210V168H70Z", { fill: fade(paint.card, paint.corkS) }),
    path("M70 84 140 66 210 84 140 100Z", { fill: paint.rustD }),
    path("M70 84 140 100 118 122 44 104Z", { fill: paint.cardL }),
    path("M210 84 140 100 162 122 236 104Z", { fill: paint.cardS }),
    path("M186 84H210V168H186Z", { fill: paint.black, opacity: 0.14 }),
    rect(88, 136, 44, 18, { rx: 3, fill: paint.paper }),
    moth(150, 44, 1, 10),
    line("M136 80C146 72 138 62 146 56", paint.paperS, 1.8, {
      strokeDasharray: "1 6",
    }),
  ],
};

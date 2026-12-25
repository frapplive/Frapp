import { paint } from "../paint";
import {
  ellipse,
  fade,
  group,
  halo,
  missing,
  path,
  type EmptyArt,
} from "../shapes";

/** A megaphone waiting for a voice. */
export const megaphone: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.45),
    group(
      "translate(98 104) rotate(-14)",
      path("M-22 22-10 60H10L4 20Z", { fill: paint.rustD }),
      path(
        "M-44-18H-10L60-54V54L-10 22H-44a12 12 0 0 1-12-12V-6a12 12 0 0 1 12-12Z",
        { fill: fade(paint.rustP, paint.rust) },
      ),
      path("M-56 4H-10L60 12V54L-10 22H-44a12 12 0 0 1-12-12Z", {
        fill: paint.rustD,
        opacity: 0.35,
      }),
      path("M-10-18V22", { stroke: paint.paper, strokeWidth: 6 }),
      ellipse(60, 0, 13, 54, { fill: paint.paper }),
      ellipse(61, 0, 8, 44, { fill: paint.rustD }),
    ),
  ],
  middle: [226, 76],
  piece: [
    missing(
      "M196 40H256A10 10 0 0 1 266 50V88A10 10 0 0 1 256 98H218L202 112V98H196A10 10 0 0 1 186 88V50A10 10 0 0 1 196 40Z",
      226,
      69,
      12,
    ),
  ],
};

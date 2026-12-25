import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  halo,
  line,
  missing,
  path,
  type EmptyArt,
} from "../shapes";

/** Tags on a ring. */
export const tags: EmptyArt = {
  back: [
    halo(paint.plum),
    circle(86, 54, 22, { stroke: paint.gold, strokeWidth: 5 }),
    group(
      "translate(86 70) rotate(26)",
      path("M-22 14 0-6 22 14V84a5 5 0 0 1-5 5H-17a5 5 0 0 1-5-5Z", {
        fill: fade(paint.tealL, paint.teal),
      }),
      circle(0, 12, 5, { fill: paint.ink }),
      line("M-10 46H10M-10 60H4", paint.tealP, 4),
    ),
    group(
      "translate(94 66) rotate(-28)",
      path("M-22 14 0-6 22 14V84a5 5 0 0 1-5 5H-17a5 5 0 0 1-5-5Z", {
        fill: fade(paint.rustP, paint.rustL),
      }),
      circle(0, 12, 5, { fill: paint.ink }),
      line("M-10 46H10M-10 60H4", paint.rustD, 4, { strokeOpacity: 0.6 }),
    ),
  ],
  middle: [206, 96],
  piece: [
    group(
      "translate(206 44)",
      missing(
        "M-26 18 0-6 26 18V104a5 5 0 0 1-5 5H-21a5 5 0 0 1-5-5Z",
        0,
        62,
        12,
      ),
    ),
  ],
};

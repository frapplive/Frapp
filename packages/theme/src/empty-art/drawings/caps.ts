import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  halo,
  line,
  missing,
  path,
  star,
  type EmptyArt,
} from "../shapes";

/** A mortarboard mid-toss. */
export const caps: EmptyArt = {
  back: [
    halo(paint.plum),
    star(60, 48, 5),
    star(222, 40, 4),
    star(40, 112, 3),
    star(140, 24, 3),
    line("M62 158Q70 130 84 122M96 170Q98 150 104 140", paint.plumP, 3, {
      strokeDasharray: "1 8",
      opacity: 0.8,
    }),
    group(
      "translate(106 88) rotate(-14)",
      path("M-30 4V26Q0 42 30 26V4Z", { fill: fade(paint.plum, paint.plumD) }),
      path("M0-26 58-2 0 22-58-2Z", {
        fill: fade(paint.plumP, paint.plumL, 1, 1),
      }),
      path("M-58-2 0 22 58-2V3L0 27-58 3Z", { fill: paint.plumD }),
      circle(0, -3, 4, { fill: paint.gold }),
      line("M0-3Q34 0 44 8V28", paint.gold, 2.5),
      path("M40 27H48L50 46H38Z", { fill: paint.gold }),
      path("M42 32V45M46 32V45", { stroke: paint.goldD, strokeWidth: 1.3 }),
    ),
  ],
  middle: [205, 136],
  piece: [
    group(
      "translate(206 132) rotate(8) scale(.8)",
      missing("M0-28 60-2 0 24-60-2ZM-31 12V30Q0 48 31 30V12", 0, -2, 14),
    ),
  ],
};

import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  halo,
  line,
  path,
  star,
  type EmptyArt,
} from "../shapes";

/** A hammock: nothing to do. */
export const hammock: EmptyArt = {
  back: [
    halo(paint.teal),
    circle(140, 52, 20, { fill: fade(paint.lit, paint.litD) }),
    star(92, 40),
    star(196, 62, 3),
    star(176, 28, 3),
    path("M6 172Q140 156 274 172V178H6Z", { fill: paint.tealD }),
    line("M44 172Q50 120 42 60", paint.rust, 9),
    line("M41 172Q47 120 39 62", paint.rustL, 2.5),
    line("M236 172Q230 120 238 60", paint.rust, 9),
    line("M233 172Q227 120 235 62", paint.rustL, 2.5),
    [
      [42, 58, 1],
      [238, 58, -1],
    ].map(([x, y, s]) =>
      group(
        `translate(${x} ${y}) scale(${s} 1)`,
        path("M0 0C-14-22-34-18-40-2-28-10-12-8 0 0Z", { fill: paint.teal }),
        path("M0 0C-24-4-36 10-34 24-26 10-12 4 0 0Z", { fill: paint.tealL }),
        path("M0 0C-2-26 14-38 30-34 16-26 8-12 0 0Z", { fill: paint.tealL }),
        path("M0 0C16-20 38-14 42 2 28-8 12-6 0 0Z", { fill: paint.teal }),
        path("M0 0C20-2 34 12 30 28 22 12 12 4 0 0Z", {
          fill: paint.tealP,
          opacity: 0.75,
        }),
      ),
    ),
    path("M47 92 82 120M233 92 198 120", {
      stroke: paint.paperS,
      strokeWidth: 2,
    }),
    path(
      "M76 116Q140 178 204 116Q196 122 190 122 140 150 90 122 84 122 76 116Z",
      { fill: paint.rustD },
    ),
    path("M76 116Q140 182 204 116Q140 160 76 116Z", {
      fill: fade(paint.rustP, paint.rustL),
    }),
    path(
      "M98 131Q100 139 104 143M119 138.5Q120 147 122 152M161 138.5Q160 147 158 152M182 131Q180 139 176 143",
      { stroke: paint.rust, strokeWidth: 4 },
    ),
    path("M88 119Q96 105 112 113L116 128Q100 130 88 119Z", {
      fill: paint.paper,
    }),
    path("M194 158h16l-2.5 14h-11Z", { fill: paint.tealP }),
    line("M204 158l5-13", paint.paper, 2),
    circle(196, 157, 5, { fill: paint.gold }),
  ],
};

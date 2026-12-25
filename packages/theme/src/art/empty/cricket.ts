import { paint } from "../paint";
import { circle, fade, halo, line, path, type EmptyArt } from "../shapes";

/** One cricket. */
export const cricket: EmptyArt = {
  back: [
    halo(paint.teal),
    line("M22 164H258", paint.steel, 3),
    line(
      "M40 164Q38 134 28 122M48 164Q50 128 62 110M236 164Q236 140 246 126M228 164Q226 146 216 136",
      paint.teal,
      4,
    ),
    line("M164 128 196 84 210 162", paint.tealL, 7),
    line("M110 134 100 162M130 138 128 162M92 126 78 160", paint.tealL, 4.5),
    path(
      "M84 118C86 100 104 96 124 100L198 122Q206 126 198 130C160 142 90 146 84 118Z",
      { fill: fade(paint.tealB, paint.teal) },
    ),
    path("M112 102Q160 100 200 124 150 126 112 102Z", { fill: paint.tealP }),
    circle(82, 112, 17, { fill: fade(paint.tealB, paint.teal) }),
    circle(76, 108, 5.5, { fill: paint.paper }),
    circle(75, 108, 2.8, { fill: paint.ink }),
    line("M70 120Q75 124 80 121", paint.tealD, 2.5),
    line("M80 96Q72 60 40 54M88 96Q90 58 118 46", paint.tealL, 2.5),
    line("M210 70q8-6 8-16M224 80q16-12 14-34", paint.lit, 3.5, {
      opacity: 0.8,
    }),
  ],
};

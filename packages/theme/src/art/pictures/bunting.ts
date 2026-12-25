import { paint } from "../paint";
import { circle, group, line, path, rect, type Art } from "../shapes";

/** A string of flags. */
export const bunting: Art = [
  group(
    "translate(3.5 2) scale(.94)",
    line("M4 9V117M116 9V117", paint.rust, 6),
    line("M3 9V117M115 9V117", paint.rustL, 2.6),
    circle(4, 7, 5, { fill: paint.gold }),
    circle(116, 7, 5, { fill: paint.gold }),
    line("M4 14Q60 48 116 14", paint.chromeL, 2.6),
    line("M4 58Q60 96 116 58", paint.chromeL, 2.6),
    group(
      "translate(20 23) rotate(24) scale(1)",
      path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
      path("M-13 0H13L0 33Z", { fill: paint.plumP }),
      path("M0 0H13L0 33Z", { fill: paint.plumL }),
      circle(-5, 8, 2, { fill: paint.paper }),
      circle(4, 8, 2, { fill: paint.paper }),
      circle(-0.5, 16, 2, { fill: paint.paper }),
      rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
      line("M-12-1.3H12", paint.tealP, 1.3),
    ),
    group(
      "translate(46 30.5) rotate(9) scale(1)",
      path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
      path("M-13 0H13L0 33Z", { fill: paint.rustP }),
      path("M0 0H13L0 33Z", { fill: paint.rustL }),
      rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
      line("M-12-1.3H12", paint.tealP, 1.3),
    ),
    group(
      "translate(74 30.5) rotate(-9) scale(1)",
      path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
      path("M-13 0H13L0 33Z", { fill: paint.goldL }),
      path("M0 0H13L0 33Z", { fill: paint.goldS }),
      path("M-10.5 6H10.5L8.9 10H-8.9ZM-7 15H7L5.5 19H-5.5Z", {
        fill: paint.paper,
        opacity: 0.85,
      }),
      rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
      line("M-12-1.3H12", paint.tealP, 1.3),
    ),
    group(
      "translate(100 23) rotate(-24) scale(1)",
      path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
      path("M-13 0H13L0 33Z", { fill: paint.tealP }),
      path("M0 0H13L0 33Z", { fill: paint.tealL }),
      group(
        "translate(0 11) rotate(0)",
        path(
          "M0 -5.5L1.49 -2.05L5.23 -1.7L2.41 0.78L3.23 4.45L0 2.53L-3.23 4.45L-2.41 0.78L-5.23 -1.7L-1.49 -2.05Z",
          {
            fill: paint.paper,
            stroke: paint.paper,
            strokeWidth: 0.66,
            strokeLinejoin: "round",
          },
        ),
      ),
      rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
      line("M-12-1.3H12", paint.tealP, 1.3),
    ),
    group(
      "translate(20 68) rotate(26) scale(1)",
      path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
      path("M-13 0H13L0 33Z", { fill: paint.goldL }),
      path("M0 0H13L0 33Z", { fill: paint.goldS }),
      group(
        "translate(0 11) rotate(0)",
        path(
          "M0 -5.5L1.49 -2.05L5.23 -1.7L2.41 0.78L3.23 4.45L0 2.53L-3.23 4.45L-2.41 0.78L-5.23 -1.7L-1.49 -2.05Z",
          {
            fill: paint.rust,
            stroke: paint.rust,
            strokeWidth: 0.66,
            strokeLinejoin: "round",
          },
        ),
      ),
      rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
      line("M-12-1.3H12", paint.tealP, 1.3),
    ),
    group(
      "translate(46 76) rotate(9) scale(1)",
      path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
      path("M-13 0H13L0 33Z", { fill: paint.tealP }),
      path("M0 0H13L0 33Z", { fill: paint.tealL }),
      path("M-10.5 6H10.5L8.9 10H-8.9ZM-7 15H7L5.5 19H-5.5Z", {
        fill: paint.paper,
        opacity: 0.85,
      }),
      rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
      line("M-12-1.3H12", paint.tealP, 1.3),
    ),
    group(
      "translate(74 76) rotate(-9) scale(1)",
      path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
      path("M-13 0H13L0 33Z", { fill: paint.plumP }),
      path("M0 0H13L0 33Z", { fill: paint.plumL }),
      group(
        "translate(0 11) rotate(0) scale(0.55)",
        path("M0 9C-13 0-11-9-5-9-2-9 0-6.5 0-5 0-6.5 2-9 5-9 11-9 13 0 0 9Z", {
          fill: paint.paper,
        }),
      ),
      rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
      line("M-12-1.3H12", paint.tealP, 1.3),
    ),
    group(
      "translate(102 68) rotate(-52) scale(.84) translate(-13 0)",
      group(
        "translate(0 0) rotate(0) scale(1)",
        path("M-11 3H16L4 35Z", { fill: paint.black, opacity: 0.22 }),
        path("M-13 0H13L0 33Z", { fill: paint.rustP }),
        path("M0 0H13L0 33Z", { fill: paint.rustL }),
        circle(-5, 8, 2, { fill: paint.paper }),
        circle(4, 8, 2, { fill: paint.paper }),
        circle(-0.5, 16, 2, { fill: paint.paper }),
        rect(-14, -2.5, 28, 5.5, { rx: 1.5, fill: paint.tealL }),
        line("M-12-1.3H12", paint.tealP, 1.3),
      ),
    ),
  ),
];

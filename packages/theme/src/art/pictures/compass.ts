import { paint } from "../paint";
import { circle, ellipse, fade, group, path, shade, type Art } from "../shapes";

/** A compass. */
export const compass: Art = [
  shade(60, 111, 54, 4, 0.3),
  path("M6 72 32 62V104L6 113Z", { fill: paint.tealP }),
  path("M32 62 60 72V113L32 104Z", { fill: paint.tealL }),
  path("M60 72 88 62V104L60 113Z", { fill: paint.tealP }),
  path("M88 62 114 72V113L88 104Z", { fill: paint.tealL }),
  path("M6 92Q20 86 32 92V104L6 113ZM88 90Q102 88 114 98V106Q100 97 88 100Z", {
    fill: paint.paper,
  }),
  path("M12 80 26 76", {
    stroke: paint.rustL,
    strokeWidth: 3,
    strokeLinecap: "round",
    strokeDasharray: "4 5",
  }),
  path("M104 77 110.5 84M110.5 78 104 83", {
    stroke: paint.paper,
    strokeWidth: 3,
    strokeLinecap: "round",
  }),
  group(
    "translate(35 34) rotate(-45)",
    ellipse(0, 0, 30, 21, { fill: paint.goldS }),
    ellipse(0, -2, 30, 20, { fill: fade(paint.goldL, paint.gold) }),
    ellipse(0, -1, 24, 15, { fill: fade(paint.plumL, paint.plum) }),
    path("M-15-4Q-10-11 0-12", {
      stroke: paint.plumP,
      strokeWidth: 3,
      strokeLinecap: "round",
    }),
  ),
  path("M90 49 95 44", { stroke: paint.goldS, strokeWidth: 8 }),
  circle(99, 40, 6, { stroke: paint.gold, strokeWidth: 4 }),
  circle(68, 74, 33, { fill: paint.goldD }),
  circle(68, 71, 33, { fill: fade(paint.goldL, paint.goldS, 1, 1) }),
  circle(68, 71, 26, { fill: paint.goldD }),
  circle(68, 72, 25, { fill: paint.paper }),
  path("M68 50V55M68 89V94M46 72H51M85 72H90", {
    stroke: paint.rustD,
    strokeWidth: 3,
    strokeLinecap: "round",
  }),
  group(
    "translate(68 72) rotate(32)",
    path("M0-21 6.5 0H-6.5Z", { fill: paint.rustL }),
    path("M0-21 6.5 0H0Z", { fill: paint.rust }),
    path("M0 21 6.5 0H-6.5Z", { fill: paint.tealL }),
    path("M0 21 6.5 0H0Z", { fill: paint.teal }),
    circle(0, 0, 3, { fill: paint.gold }),
  ),
  path("M39 64A30 30 0 0 1 56 43", {
    stroke: paint.white,
    strokeOpacity: 0.7,
    strokeWidth: 3,
    strokeLinecap: "round",
  }),
];

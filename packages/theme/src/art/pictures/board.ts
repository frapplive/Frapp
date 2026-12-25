import { paint } from "../paint";
import { circle, fade, group, line, path, rect, type Art } from "../shapes";

/** Columns of cards on a board. */
export const board: Art = [
  group(
    "translate(54 62) rotate(-8)",
    rect(-37, -46, 78, 100, { rx: 8, fill: paint.black, opacity: 0.3 }),
    rect(-39, -48, 78, 100, { rx: 8, fill: fade(paint.rustL, paint.rust) }),
    path("M-33-45H33", {
      stroke: paint.rustP,
      strokeWidth: 2,
      strokeLinecap: "round",
    }),
    path("M-32-38H32V45H-14L-32 32Z", { fill: paint.paper }),
    path("M-32 32-14 45C-16 38-17 33-15 27-21 30-26 32-32 32Z", {
      fill: paint.paperS,
    }),
    line("M-23 -19L-18.5 -14-10 -24", paint.tealL, 4.5),
    path("M-2 -18H24", {
      stroke: paint.paperD,
      strokeWidth: 4,
      strokeLinecap: "round",
    }),
    line("M-23 -1L-18.5 4-10 -6", paint.tealL, 4.5),
    path("M-2 0H18", {
      stroke: paint.paperD,
      strokeWidth: 4,
      strokeLinecap: "round",
    }),
    line("M-23 17L-18.5 22-10 12", paint.tealL, 4.5),
    path("M-2 18H12", {
      stroke: paint.paperD,
      strokeWidth: 4,
      strokeLinecap: "round",
    }),
    path("M-20-42H20V-36Q20-32 16-32H-16Q-20-32-20-36Z", { fill: paint.goldS }),
    path("M-20-46H-9A9 9 0 0 1 9-46H20V-37H-20Z", {
      fill: fade(paint.goldL, paint.gold),
    }),
    circle(0, -46, 3.5, { fill: paint.rust }),
  ),
  group(
    "translate(92 80) rotate(28)",
    path("M-3-34H9V24L3 38-3 24Z", { fill: paint.black, opacity: 0.25 }),
    rect(-6, -38, 12, 9, { rx: 3, fill: paint.rustP }),
    rect(-6, -31, 12, 6, { fill: paint.pin }),
    rect(-6, -25, 12, 47, { fill: paint.gold }),
    rect(-6, -25, 4, 47, { fill: paint.goldL }),
    rect(2, -25, 4, 47, { fill: paint.goldS }),
    path("M-6 22H6L0 37Z", { fill: paint.paper }),
    path("M-2.4 31H2.4L0 37Z", { fill: paint.plumD }),
  ),
];

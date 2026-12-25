import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  line,
  path,
  rect,
  shade,
  type Art,
} from "../shapes";

/** A camera. */
export const camera: Art = [
  shade(60, 112, 52, 4, 0.3),
  path("M15 50C-6 18 36 6 60 6S126 18 105 50", {
    stroke: paint.plumL,
    strokeWidth: 9,
    strokeLinecap: "round",
    strokeLinejoin: "round",
  }),
  path("M9 36C6 18 38 6 60 6S114 18 111 36", {
    stroke: paint.goldL,
    strokeWidth: 3,
    strokeLinecap: "round",
    strokeDasharray: "6 7",
  }),
  rect(22, 28, 18, 10, { rx: 3, fill: paint.rust }),
  rect(22, 26, 18, 9, { rx: 3, fill: paint.rustL }),
  path("M44 36 50 21Q51 19 53 19H75Q77 19 78 21L84 36Z", {
    fill: fade(paint.goldL, paint.goldS),
  }),
  rect(52, 24, 24, 10, { rx: 2, fill: paint.rustD }),
  rect(54, 26, 20, 6, { rx: 1.5, fill: paint.tealP }),
  rect(6, 37, 110, 74, { rx: 11, fill: paint.tealD }),
  path("M4 62V46a11 11 0 0 1 11-11H105a11 11 0 0 1 11 11V62Z", {
    fill: fade(paint.goldL, paint.gold),
  }),
  path("M96 35H105a11 11 0 0 1 11 11V62H96Z", {
    fill: paint.goldD,
    opacity: 0.45,
  }),
  line("M13 38.5H94", paint.white, 2, { opacity: 0.7 }),
  path("M4 50H116V97a11 11 0 0 1-11 11H15A11 11 0 0 1 4 97Z", {
    fill: fade(paint.tealL, paint.teal),
  }),
  path("M96 50H116V97a11 11 0 0 1-11 11H96Z", {
    fill: paint.tealD,
    opacity: 0.45,
  }),
  path("M4 97H116a11 11 0 0 1-11 11H15A11 11 0 0 1 4 97Z", {
    fill: paint.goldS,
  }),
  rect(92, 40, 15, 7, { rx: 2, fill: paint.white }),
  circle(16, 48, 4, { fill: paint.goldD }),
  circle(104, 50, 0, { fill: paint.goldD }),
  group(
    "translate(20 74) rotate(-8)",
    path(
      "M0 -6.5L1.76 -2.42L6.18 -2.01L2.84 0.92L3.82 5.26L0 2.99L-3.82 5.26L-2.84 0.92L-6.18 -2.01L-1.76 -2.42Z",
      {
        fill: paint.goldL,
        stroke: paint.goldL,
        strokeWidth: 0.78,
        strokeLinejoin: "round",
      },
    ),
    path(
      "M0 0L0 -6.5L1.76 -2.42ZM0 0L6.18 -2.01L2.84 0.92ZM0 0L3.82 5.26L0 2.99ZM0 0L-3.82 5.26L-2.84 0.92ZM0 0L-6.18 -2.01L-1.76 -2.42Z",
      { fill: paint.goldS },
    ),
  ),
  circle(61, 74, 32, { fill: paint.tealD }),
  circle(60, 72, 31, { fill: fade(paint.white, paint.paperD, 1, 1) }),
  circle(60, 72, 25, { fill: paint.held }),
  circle(60, 72, 20, { fill: fade(paint.plumL, paint.plumD, 0.6, 1) }),
  circle(60, 73, 12, { fill: paint.ink, opacity: 0.6 }),
  path("M63 65A8.5 8.5 0 1 0 69 79 7 7 0 0 1 63 65Z", { fill: paint.lit }),
  line("M45 68A16 16 0 0 1 55 57.5", paint.white, 4, { opacity: 0.8 }),
  circle(72, 83, 2.2, { fill: paint.plumP }),
];

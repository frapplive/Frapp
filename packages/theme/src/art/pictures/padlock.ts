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

/** A padlock. */
export const padlock: Art = [
  shade(60, 115, 38, 4, 0.3),
  group(
    "translate(15 17) rotate(24)",
    rect(-12, -7, 24, 15, { rx: 7.5, stroke: paint.steel, strokeWidth: 5 }),
    rect(-12, -8, 24, 15, { rx: 7.5, stroke: paint.ash, strokeWidth: 4.6 }),
    path("M-6-8.5H5", {
      stroke: paint.pin,
      strokeWidth: 2,
      strokeLinecap: "round",
    }),
  ),
  group(
    "translate(28 23) rotate(24)",
    rect(-11, -3.5, 22, 7, { rx: 3.5, fill: fade(paint.pin, paint.ash) }),
  ),
  group(
    "translate(42 28) rotate(20)",
    rect(-12, -7, 24, 15, { rx: 7.5, stroke: paint.steel, strokeWidth: 5 }),
    rect(-12, -8, 24, 15, { rx: 7.5, stroke: paint.ash, strokeWidth: 4.6 }),
    path("M-6-8.5H5", {
      stroke: paint.pin,
      strokeWidth: 2,
      strokeLinecap: "round",
    }),
  ),
  group(
    "translate(105 17) rotate(-24)",
    rect(-12, -7, 24, 15, { rx: 7.5, stroke: paint.steel, strokeWidth: 5 }),
    rect(-12, -8, 24, 15, { rx: 7.5, stroke: paint.ash, strokeWidth: 4.6 }),
    path("M-6-8.5H5", {
      stroke: paint.pin,
      strokeWidth: 2,
      strokeLinecap: "round",
    }),
  ),
  group(
    "translate(92 23) rotate(-24)",
    rect(-11, -3.5, 22, 7, { rx: 3.5, fill: fade(paint.pin, paint.ash) }),
  ),
  group(
    "translate(78 28) rotate(-20)",
    rect(-12, -7, 24, 15, { rx: 7.5, stroke: paint.steel, strokeWidth: 5 }),
    rect(-12, -8, 24, 15, { rx: 7.5, stroke: paint.ash, strokeWidth: 4.6 }),
    path("M-6-8.5H5", {
      stroke: paint.pin,
      strokeWidth: 2,
      strokeLinecap: "round",
    }),
  ),
  group(
    "translate(60 31) rotate(0)",
    rect(-11, -3.5, 22, 7, { rx: 3.5, fill: fade(paint.pin, paint.ash) }),
  ),
  line("M39 60V40a21 21 0 0 1 42 0V60", paint.ash, 11),
  line("M37.5 60V40A22 22 0 0 1 58 18.5", paint.pin, 5),
  path("M22 58Q22 50 30 50H90Q98 50 98 58V94Q98 114 60 114T22 94Z", {
    fill: paint.goldD,
  }),
  path("M22 56Q22 48 30 48H90Q98 48 98 56V91Q98 111 60 111T22 91Z", {
    fill: fade(paint.note, paint.goldS),
  }),
  path("M80 48H90Q98 48 98 56V91Q98 104 78 109Q86 80 80 48Z", {
    fill: paint.goldD,
    opacity: 0.5,
  }),
  line("M28 84V58Q28 54 32 54H52", paint.white, 2.8, { opacity: 0.75 }),
  line("M29 98Q38 105 58 105.5", paint.goldD, 2, { opacity: 0.6 }),
  circle(60, 77, 15, { fill: paint.goldS }),
  circle(60, 77.5, 13.5, { fill: paint.goldL }),
  path("M60 67a6.5 6.5 0 0 1 3.5 12L66 88H54L56.5 79A6.5 6.5 0 0 1 60 67Z", {
    fill: paint.rustD,
  }),
  line("M81 42C92 44 100 48 104 58", paint.chromeL, 2.2),
  group(
    "translate(104 62) rotate(-6) scale(0.86)",
    path("M-3.7 12H3.7V49Q0 54-3.7 49Z", {
      fill: fade(paint.rustP, paint.rustL, 1, 0),
    }),
    path("M3 32H13V37.5H8.5V41.5H13V47H3Z", { fill: paint.rustL }),
    path(
      "M-8 -1a8 8 0 1 0 16 0a8 8 0 1 0 -16 0ZM-3.4 -1a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0Z",
      { fillRule: "evenodd", fill: paint.rustP },
    ),
    path(
      "M-16.5 9a8 8 0 1 0 16 0a8 8 0 1 0 -16 0ZM-11.7 9a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0Z",
      { fillRule: "evenodd", fill: paint.rustP },
    ),
    path(
      "M0.5 9a8 8 0 1 0 16 0a8 8 0 1 0 -16 0ZM5.3 9a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0Z",
      { fillRule: "evenodd", fill: paint.rustL },
    ),
    path("M-6 5H0V15H-6Z", { fill: paint.rustP }),
    path("M0 6H6V15H0Z", { fill: paint.rustL }),
    rect(-6.5, 16.5, 13, 4.2, { rx: 2, fill: paint.rust }),
    line("M-9.5 5A10 10 0 0 1-4-4", paint.white, 1.8, { opacity: 0.7 }),
  ),
  line("M101 55 104 62", paint.chromeL, 2.4),
];

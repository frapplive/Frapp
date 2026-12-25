import { paint } from "../paint";
import { ellipse, fade, group, path, rect, type Art } from "../shapes";

/** A bell on a counter. */
export const bell: Art = [
  ellipse(60, 107, 52, 4, { fill: paint.black, opacity: 0.38 }),
  group(
    "translate(60 97)",
    group(
      "translate(0 0)",
      rect(-4, -66, 8, 16, { fill: paint.goldD }),
      rect(-11, -74, 22, 11, { rx: 5.5, fill: fade(paint.lit, paint.goldS) }),
    ),
    path("M-43-12C-43-40-25-57 0-57S43-40 43-12Z", {
      fill: fade(paint.goldL, paint.goldS),
    }),
    path("M14-55C32-50 43-34 43-12H25C27-30 24-45 14-55Z", {
      fill: paint.goldD,
      opacity: 0.5,
    }),
    path("M-31-21Q-29-38-15-46", {
      stroke: paint.white,
      strokeOpacity: 0.8,
      strokeWidth: 6,
      strokeLinecap: "round",
    }),
    rect(-49, -15, 98, 9, { rx: 4.5, fill: fade(paint.lit, paint.goldS) }),
    path("M-42-6H42L46 4a4 4 0 0 1-4 5H-42a4 4 0 0 1-4-5Z", {
      fill: fade(paint.rustL, paint.rust),
    }),
    path("M-39-3.5H26", {
      stroke: paint.rustP,
      strokeWidth: 1.8,
      strokeLinecap: "round",
      opacity: 0.8,
    }),
  ),
];

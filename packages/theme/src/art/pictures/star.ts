import { paint } from "../paint";
import { fade, group, path, type Art } from "../shapes";

/** A paper star. */
export const star: Art = [
  path("M2 13Q58 32 118 7", {
    stroke: paint.paperS,
    strokeWidth: 3,
    strokeLinecap: "round",
  }),
  path("M13 17V26M68.5 20V34M106 12V26", {
    stroke: paint.paperS,
    strokeWidth: 2.2,
  }),
  group(
    "translate(62 73) rotate(9)",
    path(
      "M0 -40L10.82 -14.89L38.04 -12.36L17.5 5.69L23.51 32.36L0 18.4L-23.51 32.36L-17.5 5.69L-38.04 -12.36L-10.82 -14.89Z",
      {
        fill: fade(paint.goldL, paint.gold),
        stroke: paint.goldL,
        strokeWidth: 3.6,
        strokeLinejoin: "round",
      },
    ),
    path(
      "M0 0L0 -40L10.82 -14.89ZM0 0L38.04 -12.36L17.5 5.69ZM0 0L23.51 32.36L0 18.4ZM0 0L-23.51 32.36L-17.5 5.69ZM0 0L-38.04 -12.36L-10.82 -14.89Z",
      { fill: paint.goldS },
    ),
  ),
  group(
    "translate(16 39) rotate(-14)",
    path(
      "M0 -14.5L3.92 -5.4L13.79 -4.48L6.34 2.06L8.52 11.73L0 6.67L-8.52 11.73L-6.34 2.06L-13.79 -4.48L-3.92 -5.4Z",
      {
        fill: paint.tealP,
        stroke: paint.tealP,
        strokeWidth: 1.31,
        strokeLinejoin: "round",
      },
    ),
    path(
      "M0 0L0 -14.5L3.92 -5.4ZM0 0L13.79 -4.48L6.34 2.06ZM0 0L8.52 11.73L0 6.67ZM0 0L-8.52 11.73L-6.34 2.06ZM0 0L-13.79 -4.48L-3.92 -5.4Z",
      { fill: paint.tealL },
    ),
  ),
  group(
    "translate(103 38) rotate(12)",
    path(
      "M0 -15L4.06 -5.58L14.27 -4.64L6.56 2.13L8.82 12.14L0 6.9L-8.82 12.14L-6.56 2.13L-14.27 -4.64L-4.06 -5.58Z",
      {
        fill: paint.rustP,
        stroke: paint.rustP,
        strokeWidth: 1.35,
        strokeLinejoin: "round",
      },
    ),
    path(
      "M0 0L0 -15L4.06 -5.58ZM0 0L14.27 -4.64L6.56 2.13ZM0 0L8.82 12.14L0 6.9ZM0 0L-8.82 12.14L-6.56 2.13ZM0 0L-14.27 -4.64L-4.06 -5.58Z",
      { fill: paint.rustL },
    ),
  ),
];

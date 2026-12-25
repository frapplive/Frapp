import { paint } from "../paint";
import { circle, fade, group, path, type Art } from "../shapes";

/** Keys on a ring. */
export const keys: Art = [
  group(
    "translate(-3 0)",
    circle(56, 26, 20.5, { stroke: paint.gold, strokeWidth: 5.5 }),
    path("M39 15A20.5 20.5 0 0 1 72 14", {
      stroke: paint.lit,
      strokeWidth: 2.2,
      strokeLinecap: "round",
    }),
    group(
      "translate(71 41) rotate(-37)",
      path("M-17 11-3-5Q0-8 3-5L17 11V59a4 4 0 0 1-4 4H-13a4 4 0 0 1-4-4Z", {
        fill: fade(paint.plumP, paint.plumL),
      }),
      path("M8 1 17 11V59a4 4 0 0 1-4 4H8Z", {
        fill: paint.plumD,
        opacity: 0.32,
      }),
      circle(0, 4, 6, { fill: paint.paper }),
      circle(0, 4, 3, { fill: paint.plumD }),
      path("M-9 28H8M-9 39H2", {
        stroke: paint.paper,
        strokeWidth: 4,
        strokeLinecap: "round",
      }),
    ),
    path("M71 41A20.5 20.5 0 0 0 76.5 26", {
      stroke: paint.gold,
      strokeWidth: 5.5,
      strokeLinecap: "round",
    }),
    group(
      "translate(46 46) rotate(17)",
      path("M-5.5 15H5.5V67a5.5 5.5 0 0 1-11 0Z", {
        fill: fade(paint.goldL, paint.goldS, 1, 0),
      }),
      path("M5 43H20V50.5H13.5V55.5H20V64H5Z", { fill: paint.goldS }),
      path(
        "M-20 4a20 20 0 1 0 40 0a20 20 0 1 0 -40 0ZM-8.5 2a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0Z",
        { fillRule: "evenodd", fill: fade(paint.goldL, paint.goldS, 1, 0.6) },
      ),
      path("M-7.5 27H7.5", {
        stroke: paint.goldD,
        strokeWidth: 3.6,
        strokeLinecap: "round",
      }),
      path("M-14.5 9A15 15 0 0 1-9-7.5", {
        stroke: paint.white,
        strokeOpacity: 0.8,
        strokeWidth: 3.2,
        strokeLinecap: "round",
      }),
    ),
    path("M48.5 45.1A20.5 20.5 0 0 1 36.5 32.8", {
      stroke: paint.goldD,
      strokeWidth: 9,
    }),
    path("M49.5 45.5A20.5 20.5 0 0 1 35.5 26", {
      stroke: paint.gold,
      strokeWidth: 5.5,
      strokeLinecap: "round",
    }),
  ),
];

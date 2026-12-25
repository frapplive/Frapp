import { paint } from "../paint";
import { ellipse, fade, group, path, shade, type Art } from "../shapes";

/** Two mugs meeting. */
export const mugs: Art = [
  shade(60, 111, 44, 4, 0.3),
  path("M37 41C24 31 48 24 34 9", {
    stroke: paint.paperS,
    strokeWidth: 6,
    strokeLinecap: "round",
  }),
  path("M85 35C72 26 97 19 83 4", {
    stroke: paint.paperS,
    strokeWidth: 6,
    strokeLinecap: "round",
  }),
  group(
    "translate(37 76) rotate(13)",
    path("M-17-10H-24Q-32-10 -32 0T-22 13H-17", {
      stroke: paint.tealL,
      strokeWidth: 6.5,
      strokeLinejoin: "round",
    }),
    path("M-20-24V16Q-20 27-9 27H9Q20 27 20 16V-24Z", {
      fill: fade(paint.tealP, paint.tealL),
    }),
    path("M-20-4H20V8H-20Z", { fill: paint.paper }),
    path("M10-24H20V16Q20 27 9 27H4Q10 24 10 14Z", {
      fill: paint.teal,
      opacity: 0.45,
    }),
    ellipse(0, -24, 20, 6.5, { fill: paint.paper }),
    ellipse(0, -24, 16, 4.3, { fill: paint.rustD }),
    path("M-11-22.5Q0-19.5 11-22.5", {
      stroke: paint.rust,
      strokeWidth: 1.8,
      strokeLinecap: "round",
    }),
  ),
  group(
    "translate(84 71) rotate(-13)",
    path("M17-10H24Q32-10 32 0T22 13H17", {
      stroke: paint.rust,
      strokeWidth: 6.5,
      strokeLinejoin: "round",
    }),
    path("M-20-24V16Q-20 27-9 27H9Q20 27 20 16V-24Z", {
      fill: fade(paint.rustP, paint.rustL),
    }),
    path(
      "M-6-9l3 6 6.5 1-4.7 4.6 1.1 6.5-5.9-3.1-5.8 3.1 1.1-6.5-4.7-4.6 6.5-1Z",
      { fill: paint.gold },
    ),
    path("M10-24H20V16Q20 27 9 27H4Q10 24 10 14Z", {
      fill: paint.rust,
      opacity: 0.45,
    }),
    ellipse(0, -24, 20, 6.5, { fill: paint.paper }),
    ellipse(0, -24, 16, 4.3, { fill: paint.rustD }),
    path("M-11-22.5Q0-19.5 11-22.5", {
      stroke: paint.rust,
      strokeWidth: 1.8,
      strokeLinecap: "round",
    }),
  ),
  path("M61 38V25M54 40 49 32M68 37 72 29", {
    stroke: paint.goldM,
    strokeWidth: 4,
    strokeLinecap: "round",
  }),
];

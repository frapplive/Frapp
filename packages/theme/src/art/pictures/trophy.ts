import { paint } from "../paint";
import {
  circle,
  ellipse,
  fade,
  group,
  line,
  path,
  rect,
  shade,
  type Art,
} from "../shapes";

/** A cup. */
export const trophy: Art = [
  shade(62, 112, 46, 4, 0.3),
  group(
    "translate(-5 0) rotate(4.500 78 111)",
    line(
      "M32 24H16C14 46 24 58 40 60M74 24H90C92 46 82 58 66 60",
      paint.gold,
      6.5,
    ),
    path("M66 60C82 58 92 46 90 24", {
      stroke: paint.goldS,
      strokeWidth: 6.5,
      strokeLinecap: "round",
    }),
    path("M47 70H59L62 90H44Z", { fill: paint.goldS }),
    rect(43, 68, 20, 6, { rx: 3, fill: paint.goldL }),
    path("M28 14H78C80 46 72 70 53 70S26 46 28 14Z", {
      fill: fade(paint.goldL, paint.goldM),
    }),
    path("M64 14H78C80 46 72 70 53 70 64 58 67 38 64 14Z", {
      fill: paint.goldD,
      opacity: 0.5,
    }),
    path("M36 26Q36 42 43 53", {
      stroke: paint.white,
      strokeOpacity: 0.75,
      strokeWidth: 4,
      strokeLinecap: "round",
    }),
    ellipse(53, 14, 26, 5.5, { fill: paint.goldL }),
    ellipse(53, 14.5, 20.5, 3.3, { fill: paint.goldD }),
    path("M32 90H74L78 111H28Z", { fill: fade(paint.plumL, paint.plumL) }),
    path("M64 90H74L78 111H66Z", { fill: paint.plum, opacity: 0.75 }),
    rect(42, 96, 22, 9, { rx: 1.5, fill: paint.lit }),
  ),
  group(
    "translate(93.500 95) rotate(-22)",
    circle(0, 0, 17, { fill: fade(paint.rustP, paint.rustL, 1, 1) }),
    path(
      "M-17 0Q0 5 17 0M0-17Q5 0 0 17M-11.5-12.5Q-2 0-11.5 12.5M12.5-11.5Q4 0 12.5 11.5",
      { stroke: paint.rustD, strokeWidth: 1.9 },
    ),
  ),
];

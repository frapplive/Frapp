import { paint } from "../paint";
import { circle, fade, path, rect, shade, type Art } from "../shapes";

/** A columned front. */
export const columns: Art = [
  shade(60, 112, 54, 4, 0.3),
  path("M60 32V5", {
    stroke: paint.gold,
    strokeWidth: 3.5,
    strokeLinecap: "round",
  }),
  path("M61.5 5C72 1 78 12 96 9L86 16 92 23C78 25 72 15 61.5 20Z", {
    fill: fade(paint.rustP, paint.rustL, 1, 0),
  }),
  rect(18, 52, 84, 44, { fill: fade(paint.teal, paint.tealD) }),
  path("M53 96V74a7 7 0 0 1 14 0V96Z", { fill: fade(paint.lit, paint.litD) }),
  rect(20, 54, 10, 42, { fill: paint.paper }),
  rect(26.5, 54, 3.5, 42, { fill: paint.paperS }),
  rect(18, 52, 14, 5, { rx: 1, fill: paint.tealP }),
  rect(18, 92, 14, 5, { rx: 1, fill: paint.tealP }),
  rect(39, 54, 10, 42, { fill: paint.paper }),
  rect(45.5, 54, 3.5, 42, { fill: paint.paperS }),
  rect(37, 52, 14, 5, { rx: 1, fill: paint.tealP }),
  rect(37, 92, 14, 5, { rx: 1, fill: paint.tealP }),
  rect(71, 54, 10, 42, { fill: paint.paper }),
  rect(77.5, 54, 3.5, 42, { fill: paint.paperS }),
  rect(69, 52, 14, 5, { rx: 1, fill: paint.tealP }),
  rect(69, 92, 14, 5, { rx: 1, fill: paint.tealP }),
  rect(90, 54, 10, 42, { fill: paint.paper }),
  rect(96.5, 54, 3.5, 42, { fill: paint.paperS }),
  rect(88, 52, 14, 5, { rx: 1, fill: paint.tealP }),
  rect(88, 92, 14, 5, { rx: 1, fill: paint.tealP }),
  path("M8 50 60 22 112 50V54H8Z", { fill: paint.tealP }),
  path("M26 47 60 29 94 47Z", { fill: paint.teal }),
  path("M60 22 112 50V54H100L60 29Z", { fill: paint.tealL }),
  circle(60, 40, 5, { fill: paint.gold }),
  rect(12, 97, 96, 7, { rx: 1, fill: paint.tealP }),
  rect(6, 104, 108, 8, { rx: 1, fill: paint.tealL }),
];

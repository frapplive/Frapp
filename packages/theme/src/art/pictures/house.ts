import { paint } from "../paint";
import { circle, group, path, rect, shade, type Art } from "../shapes";

/** The chapter house, its door lit. */
export const house: Art = [
  shade(60, 113, 54, 4, 0.3),
  group(
    "scale(3)",
    path("M28 5H33V14H28Z", { fill: paint.rust }),
    path("M6 17 20 6 34 17V37H6Z", { fill: paint.plumL }),
    path("M20 6 34 17V37H20Z", { fill: paint.plum }),
    path("M20 2 39 17.500 36 21 20 8 4 21 1 17.500Z", { fill: paint.rustL }),
    path("M20 2 39 17.500 36 21 20 8Z", { fill: paint.rust }),
    circle(20, 15, 2.5, { fill: paint.lit }),
    rect(9, 21.5, 5.5, 7, { rx: 0.8, fill: paint.lit }),
    rect(25.5, 21.5, 5.5, 7, { rx: 0.8, fill: paint.litD }),
    path("M16 37V26.500Q16 22.500 20 22.500T24 26.500V37Z", {
      fill: paint.gold,
    }),
    path("M20 22.500Q24 22.500 24 26.500V37H20Z", { fill: paint.goldS }),
    rect(3, 35.5, 34, 3, { rx: 1, fill: paint.rustP }),
  ),
];

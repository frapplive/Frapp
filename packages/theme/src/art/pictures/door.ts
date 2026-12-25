import { paint } from "../paint";
import { circle, fade, line, path, type Art } from "../shapes";

/** A door standing open. */
export const door: Art = [
  path("M34 90 8 114H112L86 90Z", {
    fill: fade([paint.gold, 0.85], [paint.gold, 0.1]),
  }),
  path("M22 92V28L60 6 98 28V92Z", { fill: fade(paint.plumL, paint.plum) }),
  path("M88 22 98 28V92H88Z", { fill: paint.plumD, opacity: 0.5 }),
  line("M16 31 60 5 104 31", paint.plumP, 6),
  path("M32 92V46a28 26 0 0 1 56 0V92Z", { fill: paint.paper }),
  path("M38 92V46a22 20 0 0 1 44 0V92Z", { fill: fade(paint.lit, paint.litD) }),
  path("M38 92V40L62 46V87Z", { fill: fade(paint.rustL, paint.rust) }),
  path("M43 48 57 51V64L43 63ZM43 69 57 69V82L43 85Z", {
    fill: paint.rustD,
    opacity: 0.5,
  }),
  circle(58.5, 67, 2.2, { fill: paint.goldL }),
  path("M18 92H102V98H18Z", { fill: paint.paperS }),
  path("M18 92H102V94.5H18Z", { fill: paint.paper }),
  path("M93 80H109L106.5 93H95.5Z", { fill: fade(paint.rustP, paint.rustL) }),
  path(
    "M101 80C89 78 86 68 90 61 98 65 101 71 101 80ZM101 80C113 78 116 68 112 61 104 65 101 71 101 80Z",
    { fill: paint.tealL },
  ),
  path("M101 80C95 70 96 60 101 53 106 60 107 70 101 80Z", {
    fill: paint.tealP,
  }),
  path("M38 101H82L90 114H30Z", { fill: fade(paint.rustL, paint.rust) }),
  path("M42.5 105H77.5M39.5 110H80.5", {
    stroke: paint.lit,
    strokeWidth: 2.2,
    strokeLinecap: "round",
    strokeDasharray: "6 5",
  }),
];

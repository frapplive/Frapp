import { paint } from "../paint";
import {
  ellipse,
  fade,
  group,
  line,
  path,
  rect,
  shade,
  type Art,
} from "../shapes";

/** A cork board with notes pinned to it. */
export const corkBoard: Art = [
  group(
    "translate(3 4)",
    path(
      "M8 8H113C109 22 117 32 111 46 106 58 114 70 105 82 98 90 101 102 86 106 72 111 60 103 44 109 32 113 20 107 8 112Z",
      { fill: paint.black, opacity: 0.28 },
    ),
  ),
  path(
    "M8 8H113C109 22 117 32 111 46 106 58 114 70 105 82 98 90 101 102 86 106 72 111 60 103 44 109 32 113 20 107 8 112Z",
    { fill: fade(paint.rustB, paint.corkM, 1, 1) },
  ),
  ellipse(30, 98, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(54, 100, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(94, 94, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(104, 40, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(100, 66, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(24, 72, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(66, 28, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(88, 24, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(22, 86, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  ellipse(72, 96, 1.6, 1.3, { fill: paint.rust, opacity: 0.7 }),
  path("M18 18H112L111 25H25V109L18 110Z", {
    fill: paint.rustD,
    opacity: 0.35,
  }),
  path("M2 6Q2 2 6 2H117L112 18H18Z", { fill: fade(paint.plumP, paint.plumL) }),
  path("M2 6V113L18 110V18L3 3Q2 4 2 6Z", {
    fill: fade(paint.plumL, paint.plum),
  }),
  line("M7 5.500H112", paint.plumP, 2),
  line("M4 4 17 17", paint.plumD, 1.4, { opacity: 0.6 }),
  group(
    "rotate(-7 46 48)",
    rect(28, 31, 38, 38, { rx: 1.5, fill: paint.black, opacity: 0.25 }),
    path("M26 28H64V58L56 66H26Z", { fill: fade(paint.tealP, paint.tealB) }),
    path("M64 58 56 66V58Z", { fill: paint.teal }),
    line("M33 42H55M33 50H49", paint.teal, 3),
  ),
  group(
    "rotate(6 84 62)",
    path("M66 36H106V88H66Z", { fill: paint.black, opacity: 0.25 }),
    path(
      "M63 32H103V84H95.500V76H94.500V84H87.500V76H86.500V84H79.500V76H78.500V84H71.500V76H70.500V76H63Z",
      { fill: fade(paint.white, paint.paper) },
    ),
    line("M71 43H95", paint.rustL, 4.5),
    line("M71 52H95M71 59H88", paint.paperD, 2.8),
    line("M63.500 69H102.500", paint.paperS, 1.4),
    line(
      "M75 73.500V80M83 73.500V80M91 73.500V80M99 73.500V80",
      paint.paperD,
      1.8,
    ),
  ),
  group(
    "rotate(9 40 88)",
    rect(29, 77, 32, 21, { rx: 2, fill: paint.black, opacity: 0.25 }),
    path("M27 74H59V80a3 3 0 0 0 0 7V94H27V87a3 3 0 0 0 0-7Z", {
      fill: fade(paint.goldL, paint.gold),
    }),
    line("M50 77V92", paint.goldD, 1.6),
    group(
      "translate(38 84) rotate(0)",
      path(
        "M0 -5L1.35 -1.86L4.76 -1.55L2.19 0.71L2.94 4.05L0 2.3L-2.94 4.05L-2.19 0.71L-4.76 -1.55L-1.35 -1.86Z",
        {
          fill: paint.rustL,
          stroke: paint.rustL,
          strokeWidth: 0.6,
          strokeLinejoin: "round",
        },
      ),
      path(
        "M0 0L0 -5L1.35 -1.86ZM0 0L4.76 -1.55L2.19 0.71ZM0 0L2.94 4.05L0 2.3ZM0 0L-2.94 4.05L-2.19 0.71ZM0 0L-4.76 -1.55L-1.35 -1.86Z",
        { fill: paint.rust },
      ),
    ),
  ),
  shade(47, 40, 4.5, 2, 0.3),
  group(
    "translate(44 34) rotate(14)",
    line("M0 3V8", paint.ash, 1.6),
    path("M-3-4H3L4.500 2Q0 5-4.500 2Z", { fill: paint.rustL }),
    ellipse(0, -5, 5.2, 3.2, { fill: paint.rustP }),
    line("M-2.500-6Q-1-7 1-7", paint.white, 1.2, { opacity: 0.7 }),
  ),
  shade(88, 42, 4.5, 2, 0.3),
  group(
    "translate(85 36) rotate(-10)",
    line("M0 3V8", paint.ash, 1.6),
    path("M-3-4H3L4.500 2Q0 5-4.500 2Z", { fill: paint.goldS }),
    ellipse(0, -5, 5.2, 3.2, { fill: paint.goldL }),
    line("M-2.500-6Q-1-7 1-7", paint.white, 1.2, { opacity: 0.7 }),
  ),
  shade(49, 83, 4.5, 2, 0.3),
  group(
    "translate(46 77) rotate(8)",
    line("M0 3V8", paint.ash, 1.6),
    path("M-3-4H3L4.500 2Q0 5-4.500 2Z", { fill: paint.plumL }),
    ellipse(0, -5, 5.2, 3.2, { fill: paint.plumP }),
    line("M-2.500-6Q-1-7 1-7", paint.white, 1.2, { opacity: 0.7 }),
  ),
];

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

/** A birthday cake, one of its candles blown out. */
export const cake: Art = [
  shade(60, 115, 52, 4, 0.3),
  ellipse(60, 109, 56, 6.5, { fill: paint.teal }),
  ellipse(60, 106.5, 56, 6.5, { fill: paint.tealP }),
  path("M12 72H108V102Q108 108 60 108T12 102Z", {
    fill: fade(paint.plumP, paint.plumL),
  }),
  path("M86 72H108V102Q108 106 84 107.300Z", {
    fill: paint.plum,
    opacity: 0.6,
  }),
  path(
    "M12 72C12 64 108 64 108 72V80C108 86 101 86 101 80 101 76 95 76 95 82 95 92 86 92 86 83 86 78 79 78 79 82 79 88 71 88 71 83 71 79 64 79 64 85 64 96 54 96 54 86 54 79 47 79 47 83 47 89 39 89 39 83 39 78 32 78 32 84 32 92 23 92 23 82 23 77 18 77 18 81 18 86 12 85 12 79Z",
    { fill: paint.paper },
  ),
  path(
    "M95 82C95 92 86 92 86 83 86 78 86 74 92 71L108 71V80C108 86 101 86 101 80 101 76 95 76 95 82Z",
    { fill: paint.paperS },
  ),
  path("M28 44H92V68Q92 73 60 73T28 68Z", {
    fill: fade(paint.rustP, paint.rustL),
  }),
  path("M76 44H92V68Q92 71 74 72.500Z", { fill: paint.rust, opacity: 0.6 }),
  path(
    "M28 46C28 37 92 37 92 46V51C92 57 85 57 85 52 85 49 80 49 80 53 80 60 72 60 72 53 72 50 66 50 66 53 66 58 59 58 59 53 59 50 53 50 53 55 53 63 45 63 45 54 45 50 39 50 39 53 39 58 33 58 33 53 33 50 28 54 28 50Z",
    { fill: paint.white },
  ),
  path(
    "M80 53C80 60 72 60 72 53 72 48 74 44 78 41 86 42 92 43 92 46V51C92 57 85 57 85 52 85 49 80 49 80 53Z",
    { fill: paint.paperS },
  ),
  rect(39.5, 21, 7, 22, { rx: 1.5, fill: paint.tealP }),
  line("M40 29L46 25M40 36L46 32", paint.tealL, 2.2),
  line("M43 21V18", paint.rustD, 1.6),
  path("M43 4C50 12 48 19 43 19S36 13 43 4Z", { fill: paint.litD }),
  path("M43 11C46 15 45.5 18 43 18S40 15 43 11Z", { fill: paint.white }),
  rect(56.5, 23, 7, 22, { rx: 1.5, fill: paint.goldL }),
  line("M57 31L63 27M57 38L63 34", paint.goldS, 2.2),
  line("M60 23V20", paint.rustD, 1.6),
  path("M60 6C67 14 65 21 60 21S53 15 60 6Z", { fill: paint.litD }),
  path("M60 13C63 17 62.5 20 60 20S57 17 60 13Z", { fill: paint.white }),
  rect(73.5, 21, 7, 22, { rx: 1.5, fill: paint.plumP }),
  line("M74 29L80 25M74 36L80 32", paint.plumL, 2.2),
  line("M77 21V18", paint.rustD, 1.6),
  line("M77 14C71 11 83 9 77 4", paint.chromeL, 3.2),
  circle(24, 98, 3, { fill: paint.gold }),
  circle(42, 100, 3, { fill: paint.gold }),
  circle(78, 100, 3, { fill: paint.gold }),
  circle(96, 97, 3, { fill: paint.gold }),
  group(
    "translate(60 101) rotate(0)",
    path(
      "M0 -4.5L1.22 -1.67L4.28 -1.39L1.97 0.64L2.65 3.64L0 2.07L-2.65 3.64L-1.97 0.64L-4.28 -1.39L-1.22 -1.67Z",
      {
        fill: paint.goldL,
        stroke: paint.goldL,
        strokeWidth: 0.54,
        strokeLinejoin: "round",
      },
    ),
    path(
      "M0 0L0 -4.5L1.22 -1.67ZM0 0L4.28 -1.39L1.97 0.64ZM0 0L2.65 3.64L0 2.07ZM0 0L-2.65 3.64L-1.97 0.64ZM0 0L-4.28 -1.39L-1.22 -1.67Z",
      { fill: paint.goldS },
    ),
  ),
];

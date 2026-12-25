import { paint } from "../paint";
import {
  circle,
  ellipse,
  fade,
  group,
  line,
  path,
  rect,
  type Art,
} from "../shapes";

/** A card on a lanyard. */
export const lanyard: Art = [
  group(
    "translate(2 1) scale(.96)",
    path(
      "M60 40C80 34 100 25 94 13 90 6 76 6 60 6S30 6 26 13C20 25 40 34 60 40",
      {
        stroke: paint.plumL,
        strokeWidth: 9,
        strokeLinecap: "round",
        strokeLinejoin: "round",
      },
    ),
    line("M54 35.5C38 30 24 22 28.5 14 32 8 44 7.5 60 7.5", paint.plumP, 1.8),
    group(
      "rotate(4 60 44)",
      rect(29, 53, 70, 66, { rx: 7, fill: paint.black, opacity: 0.28 }),
      rect(26, 50, 70, 65, { rx: 7, fill: paint.paperD }),
      rect(25, 48, 70, 65, { rx: 7, fill: fade(paint.white, paint.paperM) }),
      path("M25 67V55a7 7 0 0 1 7-7H88a7 7 0 0 1 7 7V67Z", {
        fill: fade(paint.tealL, paint.teal),
      }),
      rect(50, 52, 20, 5.5, { rx: 2.7, fill: paint.tealD }),
      line("M33 62H45M75 62H87", paint.tealP, 2.4),
      rect(32, 73, 28, 33, { rx: 3, fill: fade(paint.plumP, paint.plumL) }),
      path("M34 106C34 96 38 93.5 46 93.5S58 96 58 106Z", {
        fill: paint.plum,
      }),
      path("M41 89H51V96Q46 100 41 96Z", { fill: paint.rustL }),
      path("M37.5 88C36 78 41 76 46 76S56 78 54.5 88Z", {
        fill: paint.rustD,
      }),
      ellipse(46, 87, 7, 7.5, { fill: paint.rustP }),
      path("M39 85C40 80 50 82 53 85 53 78 39 78 39 85Z", {
        fill: paint.rustD,
      }),
      ellipse(43.3, 87.5, 1, 1.2, { fill: paint.rustD }),
      ellipse(48.7, 87.5, 1, 1.2, { fill: paint.rustD }),
      line("M43.5 90.5Q46 92.5 48.5 90.5", paint.rustD, 1.3),
      path("M38 79 49 64 55 80Q46 75.5 38 79Z", {
        fill: fade(paint.goldL, paint.goldS, 1, 0),
      }),
      line("M43.5 73 52 73.5", paint.rustL, 2.4),
      circle(49, 64.5, 2.6, { fill: paint.rustL }),
      line("M67 77H87", paint.rustL, 4),
      line("M67 86H85M67 93H79", paint.paperD, 2.8),
      group(
        "translate(83 102) rotate(8)",
        path(
          "M0 -6L1.62 -2.23L5.71 -1.85L2.62 0.85L3.53 4.85L0 2.76L-3.53 4.85L-2.62 0.85L-5.71 -1.85L-1.62 -2.23Z",
          {
            fill: paint.gold,
            stroke: paint.gold,
            strokeWidth: 0.72,
            strokeLinejoin: "round",
          },
        ),
        path(
          "M0 0L0 -6L1.62 -2.23ZM0 0L5.71 -1.85L2.62 0.85ZM0 0L3.53 4.85L0 2.76ZM0 0L-3.53 4.85L-2.62 0.85ZM0 0L-5.71 -1.85L-1.62 -2.23Z",
          { fill: paint.goldS },
        ),
      ),
    ),
    rect(53, 34, 14, 9, { rx: 3, fill: fade(paint.goldL, paint.goldS, 1, 0) }),
    line("M60 43V50q0 5 4.5 4", paint.gold, 4),
    line("M56 37.5H64", paint.goldD, 1.6),
  ),
];

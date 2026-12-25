import { paint, type Paint } from "../paint";
import {
  circle,
  ellipse,
  fade,
  group,
  halo,
  line,
  path,
  rect,
  type EmptyArt,
} from "../shapes";

const pin = (x: number, y: number, from: Paint, to: Paint, turn = 0) =>
  group(
    `translate(${x} ${y}) rotate(${turn})`,
    line("M3 12 12 26", paint.black, 3, { strokeOpacity: 0.35 }),
    line("M0 8V24", paint.pin, 2.5),
    path("M-8-14H8L6 2Q12 5 12 10H-12Q-12 5-6 2Z", {
      fill: fade(from, to, 1, 0),
    }),
    ellipse(0, -14, 9.5, 4, { fill: from }),
  );

/** Where pins have been. */
const HOLES = [
  [62, 52],
  [90, 140],
  [112, 60],
  [160, 142],
  [178, 50],
  [218, 88],
  [58, 104],
  [204, 142],
  [148, 48],
  [126, 146],
] as const;

/** Pins, no paper. */
export const pins: EmptyArt = {
  back: [
    halo(paint.teal),
    rect(34, 28, 212, 142, { rx: 10, fill: paint.rustD }),
    rect(34, 24, 212, 142, { rx: 10, fill: fade(paint.paper, paint.paperS) }),
    rect(44, 34, 192, 122, { rx: 4, fill: fade(paint.cork, paint.corkS) }),
    HOLES.map(([x, y]) =>
      circle(x, y, 2.2, { fill: paint.corkD, opacity: 0.55 }),
    ),
    rect(112, 62, 60, 70, { fill: paint.corkM, opacity: 0.7 }),
    pin(86, 86, paint.tealP, paint.tealL, -14),
    pin(204, 104, paint.plumP, paint.plumL, 16),
    pin(142, 72, paint.coral, paint.rustL),
  ],
};

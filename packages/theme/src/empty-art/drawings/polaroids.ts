import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  halo,
  missing,
  path,
  rect,
  star,
  type Art,
  type EmptyArt,
} from "../shapes";

const polaroid = (x: number, y: number, turn: number, picture: Art) =>
  group(
    `translate(${x} ${y}) rotate(${turn})`,
    rect(-26, -1, 56, 66, { rx: 2, fill: paint.black, opacity: 0.35 }),
    rect(-28, -4, 56, 66, { rx: 2.5, fill: paint.paper }),
    rect(-23, 1, 46, 44, { rx: 1, fill: paint.ink }),
    picture,
    path("M-4-13H4L3 6H-3Z", { fill: paint.rustP }),
    path("M1-13H4L3 6H1Z", { fill: paint.rustL }),
  );
const sunset = [
  rect(-23, 1, 46, 44, { fill: fade(paint.plum, paint.rustL) }),
  circle(8, 22, 8, { fill: paint.lit }),
  path("M-23 45V32L-10 22 2 33 12 26 23 35V45Z", { fill: paint.plumD }),
];
const party = [
  rect(-23, 1, 46, 44, { fill: fade(paint.tealL, paint.tealD) }),
  path("M-23 14Q0 24 23 10", { stroke: paint.lit, strokeWidth: 1 }),
  circle(-14, 18, 2.5, { fill: paint.lit }),
  circle(-2, 20, 2.5, { fill: paint.gold }),
  circle(11, 17, 2.5, { fill: paint.lit }),
  path(
    "M-17 45V38a5 5 0 0 1 10 0V45M-5 45V34a5.5 5.5 0 0 1 11 0V45M8 45V39a5 5 0 0 1 10 0V45Z",
    { fill: paint.ink },
  ),
];

/** Photos on a line. */
export const polaroids: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.42),
    path("M6 46Q140 86 274 46", { stroke: paint.paperS, strokeWidth: 2 }),
    polaroid(62, 62, -5, sunset),
    polaroid(140, 70, 2, party),
    star(100, 158, 4),
    star(182, 162, 3),
  ],
  middle: [215, 88],
  piece: [
    group(
      "translate(218 64) rotate(6)",
      missing("M-28-4H28V62H-28Z", 0, 28),
      path("M-4-13H4L3 6H-3Z", { fill: paint.rustP }),
    ),
  ],
};

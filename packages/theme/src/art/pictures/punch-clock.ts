import { paint } from "../paint";
import {
  circle,
  ellipse,
  fade,
  line,
  path,
  rect,
  shade,
  type Art,
} from "../shapes";

/** A time clock with a card in it. */
export const punchClock: Art = [
  shade(60, 114, 44, 4, 0.3),
  line("M90 56H106V44", paint.goldS, 6),
  circle(106, 41, 6, { fill: paint.rust }),
  circle(105, 40, 5, { fill: paint.rustL }),
  path(
    "M22 106V38C22 14 40 5 60 5S98 14 98 38V106Q98 112 92 112H28Q22 112 22 106Z",
    { fill: fade(paint.tealL, paint.teal) },
  ),
  path("M72 6C88 9 98 18 98 38V106Q98 112 92 112H82V40C82 24 80 14 72 6Z", {
    fill: paint.tealD,
    opacity: 0.5,
  }),
  line("M27 60V38C27 22 36 13 48 10.5", paint.tealP, 2.8),
  circle(60, 41, 27, { fill: paint.goldD }),
  circle(59.5, 40, 26.5, { fill: fade(paint.goldL, paint.goldS, 1, 1) }),
  circle(60, 41, 21.5, { fill: paint.paperS }),
  circle(60, 42, 20.5, { fill: paint.white }),
  line("M60 25V28.5M60 55V58.5M43.5 42H47M73 42H76.5", paint.rustD, 2.8),
  line("M60 42 51 34M60 42 69 36", paint.rustD, 3.8),
  line("M60 42V52", paint.rustL, 1.8),
  circle(60, 42, 3, { fill: paint.gold }),
  rect(34, 73, 52, 9, { rx: 4.5, fill: paint.tealP }),
  rect(37, 75, 46, 5, { rx: 2.5, fill: paint.tealD }),
  path("M44 77H81L82 118H46Z", { fill: paint.black, opacity: 0.25 }),
  path("M41 77H78L77 117H42Z", { fill: paint.paperD }),
  path("M41 77H78L76.5 115H41.5Z", {
    fill: fade(paint.paperS, paint.white),
  }),
  path("M41 83H78V88H41Z", { fill: paint.rustL }),
  line("M47 94H72M47 109H72M47 101.5H72", paint.paperS, 1.6),
  ellipse(53, 95, 2.4, 2.8, { fill: paint.tealD }),
  ellipse(66, 95, 2.4, 2.8, { fill: paint.tealD }),
  circle(49, 103, 1.9, { fill: paint.tealD }),
  circle(54, 107, 1.9, { fill: paint.tealD }),
  circle(60, 108.3, 1.9, { fill: paint.tealD }),
  circle(66, 107, 1.9, { fill: paint.tealD }),
  circle(70.5, 103, 1.9, { fill: paint.tealD }),
];

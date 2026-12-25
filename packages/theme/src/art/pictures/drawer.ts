import { paint } from "../paint";
import { ellipse, fade, line, path, rect, shade, type Art } from "../shapes";

/** A drawer pulled open, full of folders. */
export const drawer: Art = [
  shade(60, 115, 54, 4, 0.3),
  rect(12, 3, 96, 110, { rx: 6, fill: fade(paint.tealL, paint.teal) }),
  path("M94 3H102a6 6 0 0 1 6 6V107a6 6 0 0 1-6 6H94Z", {
    fill: paint.tealD,
    opacity: 0.5,
  }),
  line("M18 6H100", paint.tealP, 2.2),
  rect(20, 11, 80, 25, { rx: 3, fill: paint.tealD, opacity: 0.6 }),
  rect(20, 10, 78, 24, { rx: 3, fill: fade(paint.tealB, paint.tealL) }),
  rect(50, 14, 20, 7, { rx: 1.5, fill: paint.paper }),
  rect(48, 25, 24, 4.5, { rx: 2.2, fill: paint.goldL }),
  rect(48, 28, 24, 2, { rx: 1, fill: paint.goldD }),
  rect(16, 40, 88, 50, { rx: 2, fill: paint.tealD }),
  path("M20 90V47H28L31 43H46L49 47H100V90Z", { fill: paint.goldS }),
  path("M18 90V54H46L49 49.5H66L69 54H102V90Z", { fill: paint.rustL }),
  path("M16 90V60H72L75 55.5H92L95 60H104V90Z", { fill: paint.plumL }),
  rect(34, 44.5, 9, 1.8, { rx: 0.9, fill: paint.goldD }),
  rect(53, 51.5, 9, 1.8, { rx: 0.9, fill: paint.rustD }),
  rect(79, 57.5, 9, 1.8, { rx: 0.9, fill: paint.plumD }),
  path(
    "M34 80C31 66 32 55 34 48L43 55Q48 53.5 53 55L62 48C64 55 65 66 62 80Z",
    { fill: fade(paint.cardL, paint.rustL) },
  ),
  path("M53 55 62 48C64 55 65 66 62 80H54C58 70 57 60 53 55Z", {
    fill: paint.rust,
    opacity: 0.5,
  }),
  path("M36 52 41 56.5 36.5 60ZM60 52 55 56.5 59.5 60Z", {
    fill: paint.rustP,
  }),
  line("M46.5 55V60M50 55V60", paint.rust, 2.2),
  ellipse(42, 66, 3.4, 3.8, { fill: paint.goldL }),
  ellipse(54, 66, 3.4, 3.8, { fill: paint.goldL }),
  ellipse(42.5, 66, 1.4, 3.2, { fill: paint.ink }),
  ellipse(54.5, 66, 1.4, 3.2, { fill: paint.ink }),
  path("M46 71H50L48 73.5Z", { fill: paint.rustD }),
  path(
    "M4 78Q4 74 8 74H112Q116 74 116 78L114 105Q113.5 110 109 110H11Q6.5 110 6 105Z",
    { fill: paint.tealD },
  ),
  path(
    "M4 77Q4 73 8 73H112Q116 73 116 77L114 103Q113.5 108 109 108H11Q6.5 108 6 103Z",
    { fill: fade(paint.tealP, paint.tealL) },
  ),
  path("M98 73H112Q116 73 116 77L114 103Q113.5 108 109 108H96Z", {
    fill: paint.teal,
    opacity: 0.55,
  }),
  line("M9 75.5H110", paint.white, 2, { opacity: 0.6 }),
  ellipse(38, 75, 5.5, 4.5, { fill: paint.cardL }),
  ellipse(58, 75, 5.5, 4.5, { fill: paint.rustL }),
  line("M36.5 76V78M39.5 76V78M56.5 76V78M59.5 76V78", paint.rust, 1.4),
  rect(46, 82, 28, 10, { rx: 2, fill: paint.paper }),
  line("M51 87H65", paint.rustL, 2.8),
  rect(44, 97, 32, 5.5, { rx: 2.7, fill: paint.goldL }),
  rect(44, 100.5, 32, 2.5, { rx: 1.2, fill: paint.goldD }),
];

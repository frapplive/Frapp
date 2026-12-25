import { paint } from "../paint";
import { fade, group, line, path, rect, shade, type Art } from "../shapes";

/** A box for ideas, with one going in. */
export const suggestionBox: Art = [
  shade(58, 114, 50, 4, 0.3),
  path("M16 48H98V108Q98 113 93 113H21Q16 113 16 108Z", {
    fill: fade(paint.rustL, paint.rust),
  }),
  path("M80 48H98V108Q98 113 93 113H80Z", { fill: paint.rustD, opacity: 0.4 }),
  path("M8 48 20 28H94L106 48V54Q106 56 104 56H10Q8 56 8 54Z", {
    fill: paint.rust,
  }),
  path("M8 48 20 28H94L106 48Z", { fill: fade(paint.lit, paint.rustB) }),
  path("M8 48H106V51.5H8Z", { fill: paint.rustP }),
  path("M34 42.5 38 34.5H76L80 42.5Z", { fill: paint.rustD }),
  group(
    "rotate(8 58 38)",
    path("M43 40V4H75V40Z", { fill: paint.paperD }),
    path("M41 39V6L57 2 73 6V39Z", { fill: fade(paint.white, paint.paperM) }),
    path("M57 2 73 6V39H57Z", { fill: paint.paperS, opacity: 0.75 }),
    line(
      "M47 15 53 13.5M47 23 53 21.5M61 13.5 67 15M61 21.5 67 23",
      paint.tealL,
      3,
    ),
  ),
  path("M33 43.5 35 40H79L81 43.5Z", { fill: paint.rustB }),
  path(
    "M57 64C68 64 74 72 74 80 74 88 67 90 66 97H48C47 90 40 88 40 80 40 72 46 64 57 64Z",
    { fill: paint.goldD },
  ),
  path(
    "M56 62C67 62 73 70 73 78 73 86 66 88 65 95H47C46 88 39 86 39 78 39 70 45 62 56 62Z",
    { fill: fade(paint.lit, paint.gold) },
  ),
  line("M52 94V82L48.5 78M60 94V82L63.5 78M52 82H60", paint.goldD, 2),
  rect(47, 95, 18, 4, { rx: 2, fill: paint.paper }),
  rect(48.5, 99.5, 15, 4, { rx: 2, fill: paint.paperS }),
  line("M44.5 77Q45 69 52 67", paint.white, 2.4, { opacity: 0.8 }),
  line("M27 78H32M29.5 65 34 68M80.5 78H85M78.5 68 83 65", paint.goldL, 3),
  group(
    "translate(110 74) rotate(6)",
    rect(-5, -8, 10, 8, { rx: 3, fill: paint.rustP }),
    rect(-5, -2, 10, 5, { rx: 0, fill: paint.pin }),
    rect(1.5, -2, 3.5, 5, { rx: 0, fill: paint.ash }),
    rect(-5, 3, 10, 24, { rx: 0, fill: paint.gold }),
    rect(-5, 3, 3.2, 24, { rx: 0, fill: paint.goldL }),
    rect(1.8, 3, 3.2, 24, { rx: 0, fill: paint.goldS }),
    path("M-5 27H5L0 40Z", { fill: paint.lit }),
    path("M1.5 27H5L0 40Z", { fill: paint.litD }),
    path("M-1.9 35H1.9L0 40Z", { fill: paint.plumD }),
  ),
  line("M106 53C113 56 114 62 111 70", paint.chromeL, 2),
];

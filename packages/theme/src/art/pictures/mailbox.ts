import { paint } from "../paint";
import {
  circle,
  fade,
  group,
  line,
  path,
  rect,
  shade,
  type Art,
} from "../shapes";

/** A mailbox with a letter in it, its flag up and a snail on its roof. */
export const mailbox: Art = [
  shade(60, 115, 30, 4, 0.3),
  path("M52 78H67V114H52Z", { fill: paint.rustL }),
  path("M60 78H67V114H60Z", { fill: paint.rust }),
  path("M42 78H78L67 90H52Z", { fill: paint.rustD }),
  path(
    "M42 114C40 106 36 104 34 102 41 101 45 106 46 114ZM72 114C73 104 77 101 82 99 81 106 78 110 77 114Z",
    { fill: paint.tealL },
  ),
  path("M28 30H88C104 30 114 40 114 54V80H28Z", {
    fill: fade(paint.tealP, paint.teal),
  }),
  path("M28 62H114V80H28Z", { fill: paint.tealD, opacity: 0.35 }),
  line("M40 34H88Q100 34.5 106 43", paint.white, 2.4, { opacity: 0.5 }),
  path("M6 80V52C6 38 16 30 28 30S50 38 50 52V80Z", { fill: paint.teal }),
  path("M10 78V53C10 41 18 34 28 34S46 41 46 53V78Z", { fill: paint.tealD }),
  group(
    "rotate(-9 26 62)",
    path("M6 48H44V72H6Z", { fill: paint.paperD }),
    path("M4 46H42V70H4Z", { fill: paint.white }),
    path("M4 46 23 60 42 46Z", { fill: paint.paperS }),
    path("M4 46 23 57 42 46Z", { fill: paint.paper }),
    circle(23, 57, 4, { fill: paint.rustL }),
  ),
  path("M6 78H50L46 90Q28 94 4 90Z", { fill: fade(paint.tealP, paint.tealL) }),
  rect(22, 84, 12, 3.5, { rx: 1.7, fill: paint.gold }),
  circle(86, 58, 5.5, { fill: paint.goldD }),
  line("M86 57V16", paint.goldS, 5.5),
  line("M85 57V16", paint.goldL, 2),
  path("M84 8H108L103 15 108 22H84Z", { fill: fade(paint.rustP, paint.rustL) }),
  path("M84 17H104.5L108 22H84Z", { fill: paint.rust, opacity: 0.5 }),
  circle(86, 57, 3.5, { fill: paint.goldL }),
  path("M40 30C42 25 50 26 56 26L66 24C66 18 69 16 72 18 75 21 74 30 66 30Z", {
    fill: fade(paint.paper, paint.paperS),
  }),
  line("M70 17 69 11M73 18 75 12", paint.paperS, 1.8),
  circle(69, 10.5, 1.5, { fill: paint.paperS }),
  circle(75.3, 11.5, 1.5, { fill: paint.paperS }),
  circle(54, 18, 10, { fill: paint.rust }),
  circle(53.3, 17.3, 9.3, { fill: paint.rustL }),
  line(
    "M46.5 20C46.5 10 60 10 60 18 60 24 51 24 51 18.5 51 15 56 15 55.5 18.5",
    paint.rustP,
    2.2,
  ),
];

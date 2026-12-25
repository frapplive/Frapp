import { paint } from "../paint";
import { circle, fade, group, line, path, rect, type Art } from "../shapes";

/** Keys hung on a rack. */
export const keyRack: Art = [
  group(
    "translate(2.5 5)",
    path(
      "M12 21Q12 14 19 14H41C46 14 47 4 60 4S74 14 79 14H101Q108 14 108 21V31Q108 40 99 40H21Q12 40 12 31Z",
      { fill: paint.black, opacity: 0.28 },
    ),
  ),
  group(
    "translate(0 3)",
    path(
      "M12 21Q12 14 19 14H41C46 14 47 4 60 4S74 14 79 14H101Q108 14 108 21V31Q108 40 99 40H21Q12 40 12 31Z",
      { fill: paint.rustD },
    ),
  ),
  path(
    "M12 21Q12 14 19 14H41C46 14 47 4 60 4S74 14 79 14H101Q108 14 108 21V31Q108 40 99 40H21Q12 40 12 31Z",
    { fill: fade(paint.rustL, paint.rust) },
  ),
  line("M19 17.5H42C49 17 50 8 60 7.5", paint.rustP, 2),
  line("M20 34C40 31 44 36 54 34M70 33C80 36 90 32 100 34", paint.rustD, 1.6, {
    opacity: 0.4,
  }),
  group(
    "translate(60 15.5) rotate(0)",
    path(
      "M0 -5.5L1.49 -2.05L5.23 -1.7L2.41 0.78L3.23 4.45L0 2.53L-3.23 4.45L-2.41 0.78L-5.23 -1.7L-1.49 -2.05Z",
      {
        fill: paint.goldL,
        stroke: paint.goldL,
        strokeWidth: 0.66,
        strokeLinejoin: "round",
      },
    ),
    path(
      "M0 0L0 -5.5L1.49 -2.05ZM0 0L5.23 -1.7L2.41 0.78ZM0 0L3.23 4.45L0 2.53ZM0 0L-3.23 4.45L-2.41 0.78ZM0 0L-5.23 -1.7L-1.49 -2.05Z",
      { fill: paint.goldS },
    ),
  ),
  group(
    "translate(27 48) rotate(5) scale(1.12)",
    path("M-3.7 12H3.7V49Q0 54-3.7 49Z", {
      fill: fade(paint.goldL, paint.goldS, 1, 0),
    }),
    path("M3 32H13V37.5H8.5V41.5H13V47H3Z", { fill: paint.goldS }),
    path(
      "M-13 4a13 13 0 1 0 26 0a13 13 0 1 0 -26 0ZM-6 2a6 6 0 1 0 12 0a6 6 0 1 0 -12 0Z",
      { fillRule: "evenodd", fill: fade(paint.goldL, paint.goldS, 1, 0.6) },
    ),
    rect(-6.5, 16.5, 13, 4.2, { rx: 2, fill: paint.goldD }),
    line("M-9.5 5A10 10 0 0 1-4-4", paint.white, 1.8, { opacity: 0.7 }),
  ),
  group(
    "translate(60 48) rotate(-3) scale(1.18)",
    path("M-3.7 12H3.7V49Q0 54-3.7 49Z", {
      fill: fade(paint.tealP, paint.tealL, 1, 0),
    }),
    path("M3 32H13V37.5H8.5V41.5H13V47H3Z", { fill: paint.tealL }),
    path(
      "M-8 -1a8 8 0 1 0 16 0a8 8 0 1 0 -16 0ZM-3.4 -1a3.4 3.4 0 1 0 6.8 0a3.4 3.4 0 1 0 -6.8 0Z",
      { fillRule: "evenodd", fill: paint.tealP },
    ),
    path(
      "M-16.5 9a8 8 0 1 0 16 0a8 8 0 1 0 -16 0ZM-11.7 9a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0Z",
      { fillRule: "evenodd", fill: paint.tealP },
    ),
    path(
      "M0.5 9a8 8 0 1 0 16 0a8 8 0 1 0 -16 0ZM5.3 9a3.2 3.2 0 1 0 6.4 0a3.2 3.2 0 1 0 -6.4 0Z",
      { fillRule: "evenodd", fill: paint.tealL },
    ),
    path("M-6 5H0V15H-6Z", { fill: paint.tealP }),
    path("M0 6H6V15H0Z", { fill: paint.tealL }),
    rect(-6.5, 16.5, 13, 4.2, { rx: 2, fill: paint.teal }),
    line("M-9.5 5A10 10 0 0 1-4-4", paint.white, 1.8, { opacity: 0.7 }),
  ),
  group(
    "translate(93 48) rotate(4) scale(1.02)",
    path("M-3.7 12H3.7V49Q0 54-3.7 49Z", {
      fill: fade(paint.rustP, paint.rustL, 1, 0),
    }),
    path("M3 34H12V38H8.5V41H12V48H3Z", { fill: paint.rustL }),
    path(
      "M-9-7H9Q12-7 12-4V10L6 17H-6L-12 10V-4Q-12-7-9-7ZM-5.5 1a5.5 4.5 0 1 0 11 0a5.5 4.5 0 1 0 -11 0Z",
      { fillRule: "evenodd", fill: fade(paint.rustP, paint.rustL, 1, 0.6) },
    ),
    rect(-6.5, 16.5, 13, 4.2, { rx: 2, fill: paint.rust }),
    line("M-8.5 6V-3H-3", paint.white, 1.8, { opacity: 0.7 }),
  ),
  circle(27, 27, 6, { fill: paint.goldS }),
  circle(26.4, 26.4, 5, { fill: paint.goldL }),
  line("M27 28V41q0 6.5 7 4.5", paint.goldD, 5),
  line("M26.4 28V41q0 6 7 4", paint.gold, 3.4),
  circle(60, 27, 6, { fill: paint.goldS }),
  circle(59.4, 26.4, 5, { fill: paint.goldL }),
  line("M60 28V41q0 6.5 7 4.5", paint.goldD, 5),
  line("M59.4 28V41q0 6 7 4", paint.gold, 3.4),
  circle(93, 27, 6, { fill: paint.goldS }),
  circle(92.4, 26.4, 5, { fill: paint.goldL }),
  line("M93 28V41q0 6.5 7 4.5", paint.goldD, 5),
  line("M92.4 28V41q0 6 7 4", paint.gold, 3.4),
  line("M93 48C104 54 98 62 106 70", paint.chromeL, 1.8),
  group(
    "translate(105 68) rotate(-10)",
    path("M-8 7 0 0 8 7V29a2 2 0 0 1-2 2H-6a2 2 0 0 1-2-2Z", {
      fill: paint.paperD,
    }),
    path("M-9 6-1-1 7 6V27a2 2 0 0 1-2 2H-7a2 2 0 0 1-2-2Z", {
      fill: paint.paper,
    }),
    circle(-1, 5, 1.6, { fill: paint.rustD }),
    line(
      "M-4.5 14C-4.5 9.5 2.5 9.5 2.5 13.5 2.5 17-1 16-1 19.5",
      paint.rustL,
      2.4,
    ),
    circle(-1, 24, 1.5, { fill: paint.rustL }),
  ),
];

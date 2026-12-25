import { paint } from "../paint";
import { fade, group, line, path, type Art } from "../shapes";

/** A sticky note with a tick on it. */
export const checkedNote: Art = [
  group(
    "scale(3)",
    group(
      "rotate(-5 20 20)",
      path("M6 6H37V37H6Z", { fill: paint.goldD }),
      path("M4 4H35V26L26 35H4Z", { fill: fade(paint.note, paint.gold) }),
      path("M4 4H35V9H4Z", { fill: paint.goldS, opacity: 0.55 }),
      path("M26 35 27 27 35 26Z", { fill: paint.goldS }),
      line("M11 20.500 17 26.500 28 14", paint.teal, 4.2),
    ),
  ),
];

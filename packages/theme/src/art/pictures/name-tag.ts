import { paint } from "../paint";
import { fade, group, HELLO, line, path, type Art } from "../shapes";

/** Hello, my name is. */
export const nameTag: Art = [
  group(
    "rotate(-7 60 60)",
    path(
      "M17 25H109a10 10 0 0 1 10 10V78L96 101H17a10 10 0 0 1-10-10V35a10 10 0 0 1 10-10Z",
      { fill: paint.black, opacity: 0.32 },
    ),
    path(
      "M14 20H106a10 10 0 0 1 10 10V74Q100 76 92 97H14A10 10 0 0 1 4 87V30A10 10 0 0 1 14 20Z",
      { fill: fade(paint.card, paint.rust) },
    ),
    path("M15 23H104", {
      stroke: paint.rustP,
      strokeWidth: 2,
      strokeLinecap: "round",
      opacity: 0.8,
    }),
    group("translate(60 62) scale(1.15)", line(HELLO, paint.white, 2.4)),
    path(
      "M13 47H107a3 3 0 0 1 3 3V75Q99 77 93 89H13a3 3 0 0 1-3-3V50a3 3 0 0 1 3-3Z",
      { fill: fade(paint.paper, paint.paperM) },
    ),
    group(
      "translate(50 71)",
      line(
        "M-32 9C-26-8-20-4-23 6S-14 12-10 2-2-2-4 7 6 8 10 1 18 2 16 8 26 9 32 2",
        paint.ink,
        3.4,
      ),
    ),
    path("M116 74Q98 73 92 97 90 84 84 78 102 80 116 74Z", {
      fill: paint.rustD,
      opacity: 0.35,
    }),
    path("M116 74Q104 79 88 73 95 84 92 97 103 90 116 74Z", {
      fill: fade(paint.white, paint.paperS, 1, 1),
    }),
  ),
];

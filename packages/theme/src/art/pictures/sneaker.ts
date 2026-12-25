import { paint } from "../paint";
import { fade, group, path, shade, type Art } from "../shapes";

/** A running shoe. */
export const sneaker: Art = [
  shade(70, 113, 32, 3.5, 0.3),
  path(
    "M48 42C36 40 38 14 23 16 14 17 12 27 1 17L6 26 1 34C13 42 17 31 23 30 30 29 27 56 44 56Z",
    { fill: fade(paint.goldL, paint.gold, 1, 0) },
  ),
  path("M48 42C36 40 38 14 23 16 30 20 27 56 44 56Z", { fill: paint.goldS }),
  path("M5 61H17M2 75H16M8 89H20", {
    stroke: paint.tealL,
    strokeWidth: 3.5,
    strokeLinecap: "round",
  }),
  group(
    "translate(9 11) rotate(-15 50 56) scale(.93)",
    path("M22 44Q36 36 54 36L50 56H26Z", { fill: paint.plumD }),
    path(
      "M17 84C15 70 22 62 17 47Q17 41 23 42C29 53 43 53 48 38Q50 33 56 35L64 43C71 55 80 60 92 63 104 66 111 73 111 84Z",
      { fill: fade(paint.plumP, paint.plumL) },
    ),
    path(
      "M17 84C15 70 22 62 17 47L23 42C25 47 29 50 33 50 36 62 34 74 30 84Z",
      { fill: paint.plum },
    ),
    path("M92 63C104 66 111 73 111 84H86C84 76 86 68 92 63Z", {
      fill: paint.plum,
    }),
    path("M42 82 58 58 68 62 58 82Z", { fill: paint.gold }),
    path("M66 45 58 52M73 53 65 60M81 59 74 66", {
      stroke: paint.paper,
      strokeWidth: 4,
      strokeLinecap: "round",
    }),
    path("M15 80Q40 85 62 81T112 80Q116 92 104 94H24Q11 93 15 80Z", {
      fill: paint.paper,
    }),
    path("M14 87Q60 91 113 86 113 94 104 94H24Q14 94 14 87Z", {
      fill: paint.paperS,
    }),
    path("M20 95H36M44 95H60M68 95H84M92 95H104", {
      stroke: paint.rustL,
      strokeWidth: 5,
      strokeLinecap: "round",
    }),
  ),
];

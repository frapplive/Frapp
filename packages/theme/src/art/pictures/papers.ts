import { paint } from "../paint";
import { group, rect, shade, type Art } from "../shapes";

/** One written sheet, its heading a bar and its lines under it. */
const sheet = (of: "front" | "back"): Art => [
  rect(0, 0, 62, 78, {
    rx: 5,
    fill: of === "front" ? paint.paper : paint.paperD,
  }),
  rect(8, 10, 28, 5, { rx: 2.5, fill: paint.plum }),
  ...[24, 33, 42, 51].map((y, at) =>
    rect(8, y, at === 3 ? 24 : 46, 3, {
      rx: 1.5,
      fill: of === "front" ? paint.paperS : paint.ash,
    }),
  ),
];

/** Two sheets of paper, one laid over the other. */
export const papers: Art = [
  shade(64, 112, 44, 4, 0.3),
  group("translate(12 16) rotate(-8 31 39)", sheet("back")),
  group("translate(44 24) rotate(6 31 39)", sheet("front")),
];

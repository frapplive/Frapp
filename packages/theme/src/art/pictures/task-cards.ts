import { paint } from "../paint";
import { fade, group, line, path, rect, type Art } from "../shapes";

/** A task's card, its middle at 50 across and `y` down: its box, and its words. */
const card = (y: number, tilt: number, words: number, ticked: boolean) =>
  group(
    `translate(50 ${y}) rotate(${tilt})`,
    rect(-44, -15, 88, 32, { rx: 8, fill: paint.black, opacity: 0.4 }),
    rect(-44, -16, 88, 32, { rx: 8, fill: fade(paint.steel, paint.held) }),
    path("M-36-16h18v32h-18a8 8 0 0 1-8-8v-16a8 8 0 0 1 8-8Z", {
      fill: fade(paint.paper, paint.paperM),
    }),
    rect(-37.5, -6.5, 13, 13, {
      rx: 3,
      stroke: paint.ink,
      strokeWidth: 2.2,
      fill: "none",
    }),
    ...(ticked ? [line("M-34 0.500l3 3 7-8.500", paint.ink, 2.8)] : []),
    rect(-10, -6.5, words, 4.6, { rx: 2.3, fill: paint.white }),
    rect(-10, 3, 24, 3.8, { rx: 1.9, fill: paint.pin, opacity: 0.6 }),
  );

/** Two tasks, one of them done. */
export const taskCards: Art = [
  group("scale(1.2)", card(30, -7, 44, false), card(67, 5, 34, true)),
];

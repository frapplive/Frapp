import { paint } from "../paint";
import {
  fade,
  group,
  halo,
  line,
  missing,
  path,
  rect,
  shade,
  type EmptyArt,
} from "../shapes";

/** Four weeks of days, less the one that popped out and the two before it starts. */
const days = [0, 1, 2, 3].flatMap((week) =>
  [0, 1, 2, 3, 4, 5]
    .filter((day) => !(week === 2 && day === 4) && !(week === 0 && day < 2))
    .map((day) =>
      rect(82 + day * 19, 84 + week * 18, 14, 13, {
        rx: 3,
        fill: paint.paperS,
        opacity: week === 3 && day > 3 ? 0.35 : 0.8,
      }),
    ),
);

/** A desk calendar with one day popped out. */
export const calendar: EmptyArt = {
  back: [
    halo(paint.rust, 140, 100, 135, 92, 0.45),
    shade(140, 172, 92),
    path("M66 60H222L230 168H60Z", { fill: paint.rustD }),
    rect(66, 42, 146, 122, { rx: 9, fill: paint.paperD }),
    rect(69, 38, 140, 122, { rx: 8, fill: fade(paint.paper, paint.paperM) }),
    path("M69 74V46a8 8 0 0 1 8-8H201a8 8 0 0 1 8 8V74Z", {
      fill: fade(paint.rustL, paint.rust),
    }),
    line("M84 57H122M170 57H194", paint.rustP, 5),
    days,
    [92, 116, 140, 164, 188].map((x) => [
      line(`M${x} 44V31`, paint.ash, 4),
      line(`M${x - 1} 43V32`, paint.pin, 1.3),
    ]),
    rect(158, 120, 14, 13, { rx: 3, fill: paint.rustP }),
  ],
  middle: [205, 122],
  piece: [
    group(
      "rotate(9 205 122)",
      rect(180, 98, 50, 48, { rx: 10, fill: paint.pane }),
      missing(
        "M190 99H220a9 9 0 0 1 9 9V137a9 9 0 0 1-9 9H190a9 9 0 0 1-9-9V108a9 9 0 0 1 9-9Z",
        205,
        122.5,
        12,
      ),
    ),
  ],
};

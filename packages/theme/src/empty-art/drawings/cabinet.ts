import { paint } from "../paint";
import {
  fade,
  group,
  halo,
  line,
  missing,
  moth,
  path,
  rect,
  shade,
  type EmptyArt,
} from "../shapes";

/** A filing cabinet, a moth. */
export const cabinet: EmptyArt = {
  back: [
    halo(paint.teal),
    shade(122, 176, 64),
    rect(72, 26, 98, 150, { rx: 6, fill: fade(paint.tealL, paint.teal) }),
    path("M152 26H164a6 6 0 0 1 6 6V170a6 6 0 0 1-6 6H152Z", {
      fill: paint.tealD,
      opacity: 0.55,
    }),
    [34, 128].map((y) => [
      rect(80, y, 82, 40, {
        rx: 4,
        fill: paint.teal,
        stroke: paint.tealP,
        strokeOpacity: 0.45,
        strokeWidth: 1.5,
      }),
      rect(108, y + 8, 26, 10, { rx: 2, fill: paint.paper }),
      line(`M110 ${y + 27}H132`, paint.tealP, 4),
    ]),
    path("M80 80H162L168 92H74Z", { fill: paint.ink }),
    path("M84 83H158", { stroke: paint.tealD, strokeWidth: 3 }),
    rect(66, 92, 110, 38, { rx: 4, fill: paint.tealD }),
    rect(66, 89, 110, 38, { rx: 4, fill: fade(paint.tealB, paint.tealL) }),
    rect(106, 97, 30, 11, { rx: 2, fill: paint.paper }),
    line("M108 117H134", paint.tealP, 4.5),
    line("M150 82C166 66 158 56 174 50", paint.paperS, 1.8, {
      strokeDasharray: "1 6",
    }),
    moth(190, 42, 1.05, 16),
  ],
  middle: [221, 122],
  piece: [
    group(
      "rotate(8 220 122)",
      missing("M198 92H232L244 104V152H198Z", 221, 124),
    ),
  ],
};

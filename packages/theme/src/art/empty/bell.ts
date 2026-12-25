import { paint } from "../paint";
import {
  circle,
  fade,
  halo,
  line,
  path,
  rect,
  shade,
  type EmptyArt,
} from "../shapes";

/** A bell, asleep. */
export const bell: EmptyArt = {
  back: [
    halo(paint.plum),
    shade(136, 172, 62),
    circle(136, 156, 13, { fill: paint.goldD }),
    path(
      "M136 46C100 46 92 78 92 104 92 130 84 138 74 150H198C188 138 180 130 180 104 180 78 172 46 136 46Z",
      { fill: fade(paint.goldL, paint.goldS) },
    ),
    path(
      "M160 52C176 62 180 82 180 104 180 130 188 138 198 150H168C166 120 172 80 160 52Z",
      { fill: paint.goldD, opacity: 0.45 },
    ),
    line("M106 84Q110 66 122 60", paint.white, 5, { strokeOpacity: 0.7 }),
    rect(68, 146, 136, 12, { rx: 6, fill: fade(paint.goldL, paint.goldR) }),
    line("M112 112Q119 119 126 112M146 112Q153 119 160 112", paint.rustD, 3.5),
    line("M131 127Q136 131 141 127", paint.rustD, 3),
    path("M100 64Q134 34 170 60 158 22 206 34 200 6 150 14 108 22 100 64Z", {
      fill: fade(paint.plumL, paint.plum),
    }),
    path("M95 66Q134 32 176 62L172 73Q134 48 100 77Z", { fill: paint.paper }),
    circle(208, 38, 9, { fill: paint.paper }),
    line("M212 96h13l-13 15h13M234 70h17l-17 20h17", paint.plumP, 4),
  ],
};

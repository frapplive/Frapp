import { paint, type Paint } from "../paint";
import {
  fade,
  group,
  halo,
  line,
  missing,
  path,
  rect,
  type EmptyArt,
} from "../shapes";

const doneNote = (x: number, y: number, turn: number, from: Paint, to: Paint) =>
  group(
    `translate(${x} ${y}) rotate(${turn})`,
    rect(-27, -23, 56, 54, { fill: paint.black, opacity: 0.3 }),
    path("M-28-26H28V20L18 30H-28Z", { fill: fade(from, to) }),
    path("M28 20H18V30Z", { fill: to }),
    path("M28 20H18V30Z", { fill: paint.black, opacity: 0.25 }),
    line("M-13 2-4 11 14-10", paint.ink, 5, { strokeOpacity: 0.72 }),
  );

/** Sticky notes, one spot left. */
export const notes: EmptyArt = {
  back: [
    halo(paint.plum),
    rect(38, 24, 204, 148, { rx: 12, fill: paint.rustD }),
    rect(38, 20, 204, 148, { rx: 12, fill: fade(paint.rustL, paint.rust) }),
    rect(47, 29, 186, 130, { rx: 6, fill: fade(paint.board, paint.plumD) }),
    doneNote(92, 68, -5, paint.note, paint.gold),
    doneNote(188, 66, 4, paint.tealP, paint.tealL),
    doneNote(94, 124, 3, paint.rustP, paint.rustL),
  ],
  middle: [186, 124],
  piece: [
    group("rotate(-3 186 124)", missing("M160 98H212V150H160Z", 186, 124)),
  ],
};

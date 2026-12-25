import { paint } from "../paint";
import {
  ellipse,
  fade,
  halo,
  line,
  missing,
  path,
  type EmptyArt,
} from "../shapes";

/** A watering can and a gap in the bed. */
export const garden: EmptyArt = {
  back: [
    halo(paint.teal),
    path("M20 160Q140 146 262 160V178H20Z", { fill: paint.rustD }),
    line("M20 160Q140 146 262 160", paint.rust, 4),
    path("M46 92Q40 60 76 62 104 62 100 92", {
      stroke: paint.teal,
      strokeWidth: 7,
    }),
    path("M112 128 156 88", { stroke: paint.teal, strokeWidth: 12 }),
    line("M146 76 170 98", paint.tealP, 9),
    path("M36 92H116L110 156H42Z", { fill: fade(paint.tealL, paint.teal) }),
    path("M98 92H116L110 156H96Z", { fill: paint.tealD, opacity: 0.5 }),
    ellipse(76, 92, 40, 7, { fill: paint.tealP }),
    ellipse(76, 92, 34, 4.5, { fill: paint.tealD }),
    line(
      "M174 104v7M184 112v8M176 124v8M192 130v7M184 140v6",
      paint.tealP,
      3.5,
    ),
  ],
  middle: [220, 119],
  piece: [
    missing(
      "M218 156V120C200 122 190 108 192 94 210 94 218 104 218 118 218 96 228 82 248 82 250 104 238 118 218 120",
      219,
      142,
      11,
    ),
  ],
};

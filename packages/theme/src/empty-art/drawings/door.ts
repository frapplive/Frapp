import { paint } from "../paint";
import { circle, fade, glow, halo, line, path, type EmptyArt } from "../shapes";

/** The front door, light under it. */
export const door: EmptyArt = {
  back: [
    halo(paint.plum),
    path("M112 172 64 192H216L168 172Z", {
      fill: fade([paint.lit, 0.55], [paint.lit, 0]),
    }),
    path("M56 172V40H224V172Z", { fill: fade(paint.wall, paint.plumD) }),
    [60, 80, 100, 120, 140, 160].map((y) =>
      path(`M56 ${y}H224`, {
        stroke: paint.ink,
        strokeOpacity: 0.35,
        strokeWidth: 1.5,
      }),
    ),
    path("M100 172V62H180V172Z", { fill: paint.paper }),
    path("M107 172V69H173V172Z", { fill: fade(paint.lit, paint.litD) }),
    path("M107 69 144 78V164L107 172Z", {
      fill: fade(paint.rustL, paint.rust),
    }),
    path("M115 82 138 88V120L115 116ZM115 126 138 130V156L115 160Z", {
      fill: paint.rustD,
      opacity: 0.55,
    }),
    circle(140, 128, 3, { fill: paint.gold }),
    [80, 200].map((x) => [
      path(`M${x - 7} 86h14l3 16H${x - 10}Z`, { fill: paint.lit }),
      line(`M${x} 80V86M${x - 10} 103H${x + 10}`, paint.gold, 3),
      circle(x, 96, 26, { fill: glow(paint.lit, 0.35) }),
    ]),
    path("M92 52H188L180 62H100Z", { fill: paint.paperS }),
    line("M44 172H236", paint.steel, 3),
    path("M196 172V150h22v22Z", { fill: paint.rust }),
    path(
      "M207 150C196 146 192 134 198 126 204 132 207 138 207 150ZM207 150C218 146 222 134 216 126 210 132 207 138 207 150ZM207 150C201 138 203 126 207 118 211 126 213 138 207 150Z",
      { fill: paint.tealL },
    ),
  ],
};

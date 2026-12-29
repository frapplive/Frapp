import { paint } from "./paint";
import {
  circle,
  fade,
  glow,
  line,
  path,
  rect,
  shade,
  type Art,
} from "./shapes";

/** Each app's tile: the lights hang between them. */
const TILE = { top: 84, side: 64, corner: 18 };

/**
 * Lights strung over two apps at night: Claude's on the left, Frapp's on the
 * right. They hang unlit until the two are connected, then come on one by one
 * (`packages/ui/src/string-lights`). Drawn for the width of a window, and
 * again for a phone's.
 */
function strung(width: number, height: number, inset: number) {
  const [from, to, middle] = [width * 0.2, width * 0.8, width / 2];
  const [top, dip] = [34, 116];
  const left = Math.round(width * inset);
  const right = width - left - TILE.side;
  const tile = (x: number, ...fills: Parameters<typeof rect>[4][]): Art => [
    shade(x + TILE.side / 2, TILE.top + TILE.side + 3, 30, 5, 0.35),
    fills.map((fill) =>
      rect(x, TILE.top, TILE.side, TILE.side, { rx: TILE.corner, ...fill }),
    ),
  ];
  const bulbs = Array.from({ length: 7 }, (_, index) => {
    const t = (index + 0.5) / 7;
    const at = (a: number, b: number, c: number) =>
      (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c;
    const [x, y] = [at(from, middle, to), at(top, dip, top)];
    const glass = `M${x - 3} ${y + 5}C${x - 9} ${y + 13} ${x - 6} ${y + 21} ${x} ${y + 21}C${x + 6} ${y + 21} ${x + 9} ${y + 13} ${x + 3} ${y + 5}Z`;
    return {
      unlit: [
        rect(x - 3, y - 1, 6, 6, { rx: 1.5, fill: paint.ink }),
        path(glass, { fill: paint.steel }),
      ] as Art,
      lit: [
        circle(x, y + 11, 30, { fill: glow(paint.note, 0.62) }),
        rect(x - 3, y - 1, 6, 6, { rx: 1.5, fill: paint.ink }),
        path(glass, { fill: paint.lit }),
      ] as Art,
    };
  });
  return {
    width,
    height,
    night: [
      rect(0, 0, width, height, { rx: 20, fill: paint.ink }),
      rect(0, 0, width, height, {
        rx: 20,
        fill: fade([paint.plumD, 0.55], [paint.board, 0.6]),
      }),
      line(
        `M0 20Q${width * 0.08} 40 ${from} ${top}Q${middle} ${dip} ${to} ${top}Q${width * 0.92} 40 ${width} 20`,
        paint.ink,
        2,
      ),
      bulbs.map(({ unlit }) => unlit),
    ] as Art,
    /** Each light, lit, from left to right. */
    lights: bulbs.map(({ lit }) => lit),
    tiles: [
      tile(left, { fill: paint.paper }),
      tile(right, { fill: paint.pane }, { fill: paint.mullion, opacity: 0.3 }),
    ] as Art,
    /** The middle of each tile, where its app's mark goes. */
    claude: { x: left + TILE.side / 2, y: TILE.top + TILE.side / 2 },
    frapp: { x: right + TILE.side / 2, y: TILE.top + TILE.side / 2 },
  };
}

export const STRING_LIGHTS = {
  wide: strung(566, 196, 0.18),
  narrow: strung(346, 184, 0.12),
} as const;

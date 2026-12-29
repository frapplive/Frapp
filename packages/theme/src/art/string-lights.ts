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

/** The night they hang in, over a box `width` by `height`. */
const night = (width: number, height: number, rx = 0): Art => [
  rect(0, 0, width, height, { rx, fill: paint.ink }),
  rect(0, 0, width, height, {
    rx,
    fill: fade([paint.plumD, 0.55], [paint.board, 0.6]),
  }),
];

/** An app's tile, standing in the night: the lights hang between the two. */
function tile(
  x: number,
  y: number,
  side: number,
  ...fills: Parameters<typeof rect>[4][]
): Art {
  const size = side / 64;
  return [
    shade(x + side / 2, y + side + 3 * size, 30 * size, 5 * size, 0.35),
    fills.map((fill) => rect(x, y, side, side, { rx: 18 * size, ...fill })),
  ];
}
const CLAUDE_TILE = [{ fill: paint.paper }];
const FRAPP_TILE = [
  { fill: paint.pane },
  { fill: paint.mullion, opacity: 0.3 },
];

/** A light hanging at a point of its string, off and on. */
function bulb(
  x: number,
  y: number,
  { size = 1, shine = 30 }: { size?: number; shine?: number } = {},
) {
  const at = (across: number, down: number) =>
    `${x + across * size} ${y + down * size}`;
  const glass = path(
    `M${at(-3, 5)}C${at(-9, 13)} ${at(-6, 21)} ${at(0, 21)}C${at(6, 21)} ${at(9, 13)} ${at(3, 5)}Z`,
    {},
  );
  const drawn = (fill: Parameters<typeof path>[1]["fill"]): Art => [
    rect(x - 3 * size, y - 1, 6 * size, 6 * size, {
      rx: 1.5 * size,
      fill: paint.ink,
    }),
    { ...glass, attributes: { ...glass.attributes, fill } },
  ];
  return {
    unlit: drawn(paint.steel),
    lit: [
      circle(x, y + 11 * size, shine, { fill: glow(paint.note, 0.62) }),
      drawn(paint.lit),
    ] as Art,
  };
}

/** Points along a string from `from` to `to`, pulled down by its middle. */
function along(
  count: number,
  [from, middle, to]: readonly [number, number, number],
  [top, pull]: readonly [number, number],
) {
  return Array.from({ length: count }, (_, index) => {
    const t = (index + 0.5) / count;
    const at = (a: number, b: number, c: number) =>
      (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c;
    return [at(from, middle, to), at(top, pull, top)] as const;
  });
}

/**
 * Lights strung over two apps at night: Claude's on the left, Frapp's on the
 * right. They hang unlit until the two are connected, then come on one by one
 * (`packages/ui/src/string-lights`). Drawn for the width of a window, and
 * again for a phone's.
 */
function strung(width: number, height: number, inset: number) {
  const [from, to, middle] = [width * 0.2, width * 0.8, width / 2];
  const [top, dip] = [34, 116];
  const [tileTop, side] = [84, 64];
  const left = Math.round(width * inset);
  const right = width - left - side;
  const bulbs = along(7, [from, middle, to], [top, dip]).map(([x, y]) =>
    bulb(x, y),
  );
  return {
    width,
    height,
    night: [
      night(width, height, 20),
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
      tile(left, tileTop, side, ...CLAUDE_TILE),
      tile(right, tileTop, side, ...FRAPP_TILE),
    ] as Art,
    side,
    /** The middle of each tile, where its app's mark goes. */
    claude: { x: left + side / 2, y: tileTop + side / 2 },
    frapp: { x: right + side / 2, y: tileTop + side / 2 },
  };
}

export const STRING_LIGHTS = {
  wide: strung(566, 196, 0.18),
  narrow: strung(346, 184, 0.12),
} as const;

/**
 * The same night as a whole page (#9424), in parts its page lays out: the sky,
 * stretched behind all of it; the lights, strung from one side to the other
 * along the top; and each app's tile, standing at its own side.
 */
function scene() {
  const [width, height, top, dip] = [1050, 128, 30, 62];
  const swags = [0, 1, 2].map((swag) => {
    const [from, to] = [(swag * width) / 3, ((swag + 1) * width) / 3];
    return [from, (from + to) / 2, to] as const;
  });
  // A string hangs halfway to the point that pulls it.
  const pull = top + 2 * dip;
  const bulbs = swags.flatMap((swag) =>
    along(5, swag, [top, pull]).map(([x, y]) =>
      bulb(x, y, { size: 1.62, shine: 62 }),
    ),
  );
  const side = 100;
  return {
    /** One by one, to be stretched. */
    sky: night(1, 1),
    strand: {
      width,
      height,
      string: [
        line(
          `M0 ${top}${swags.map(([, middle, to]) => `Q${middle} ${pull} ${to} ${top}`).join("")}`,
          paint.ink,
          2.4,
        ),
        bulbs.map(({ unlit }) => unlit),
      ] as Art,
      lights: bulbs.map(({ lit }) => lit),
    },
    side,
    claude: tile(0, 0, side, ...CLAUDE_TILE),
    frapp: tile(0, 0, side, ...FRAPP_TILE),
  };
}

export const STRING_LIGHTS_SCENE = scene();

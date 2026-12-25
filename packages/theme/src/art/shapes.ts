import { paint, type Paint } from "./paint";

/**
 * What Frapp's pictures are made of: the empty screens' scenes (`empty/`) and
 * the things on a card (`pictures/`). A picture is plain data: SVG's own shapes
 * and two kinds of gradient, nothing the phone's `react-native-svg` can't draw
 * (no filter, no mask, no font). `packages/ui/src/drawing` turns it into
 * elements on web and the phone, so a drawing is written once. Attributes are
 * SVG's, spelled as React spells them.
 */

type Stop = Paint | readonly [color: Paint, opacity: number];

/** From one paint to another, down the shape unless `x2`, `y2` say otherwise. */
export type Fade = {
  readonly kind: "fade";
  readonly stops: readonly [Stop, Stop];
  readonly x2: number;
  readonly y2: number;
};
/** A light that is strongest in the middle and gone at the edge. */
export type Glow = {
  readonly kind: "glow";
  readonly stops: readonly [Stop, Stop];
};
type Gradient = Fade | Glow;

type Attributes = {
  readonly fill?: Paint | Gradient | "none";
  readonly stroke?: Paint;
  readonly strokeWidth?: number;
  readonly strokeOpacity?: number;
  readonly strokeLinecap?: "round";
  readonly strokeLinejoin?: "round";
  readonly strokeDasharray?: string;
  readonly fillOpacity?: number;
  /** `evenodd` for a shape with a hole in it. */
  readonly fillRule?: "evenodd";
  readonly opacity?: number;
  readonly rx?: number;
};

type ShapeName = "path" | "rect" | "circle" | "ellipse" | "g";

type Node = {
  readonly shape: ShapeName;
  readonly attributes: Attributes & Readonly<Record<string, unknown>>;
  readonly children?: Art;
  /** The + in the missing piece, left out for someone who can't add it. */
  readonly plus?: true;
};
/** Shapes in the order they are drawn, back to front. */
export type Art = readonly (Node | Art)[];

/**
 * One picture, on a grid of `ART_WIDTH` by `ART_HEIGHT`. `piece` is what is
 * missing from the scene: the one part that moves, dropping in once, and the
 * one that holds the +. `middle` is the piece's own middle on the grid, which it
 * grows from. `front` is what stands before it.
 */
export type EmptyArt = {
  readonly back: Art;
  readonly front?: Art;
} & (
  | { readonly piece: Art; readonly middle: readonly [x: number, y: number] }
  | { readonly piece?: undefined }
);

export const ART_WIDTH = 280;
export const ART_HEIGHT = 200;

export function fade(from: Stop, to: Stop, x2 = 0, y2 = 1): Fade {
  return { kind: "fade", stops: [from, to], x2, y2 };
}

export function glow(color: Paint, opacity: number): Glow {
  return {
    kind: "glow",
    stops: [
      [color, opacity],
      [color, 0],
    ],
  };
}

export function path(d: string, attributes: Attributes): Node {
  return { shape: "path", attributes: { fill: "none", d, ...attributes } };
}

/** A path that is a line: round at its ends and its corners. */
export function line(
  d: string,
  stroke: Paint,
  strokeWidth: number,
  attributes: Attributes = {},
): Node {
  return path(d, {
    stroke,
    strokeWidth,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    ...attributes,
  });
}

export function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  attributes: Attributes,
): Node {
  return { shape: "rect", attributes: { x, y, width, height, ...attributes } };
}

export function circle(
  cx: number,
  cy: number,
  r: number,
  attributes: Attributes,
): Node {
  return {
    shape: "circle",
    attributes: { fill: "none", cx, cy, r, ...attributes },
  };
}

export function ellipse(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  attributes: Attributes,
): Node {
  return { shape: "ellipse", attributes: { cx, cy, ry, ...attributes, rx } };
}

export function group(transform: string, ...children: Art): Node {
  return { shape: "g", attributes: { transform }, children };
}

/* Parts several pictures share. */

/** "HELLO" in strokes, so neither app needs a font for it. */
export const HELLO =
  "M-27-29V-19.5M-20-29V-19.5M-27-24.3H-20M-9-29H-15V-19.5H-9M-15-24.3H-10M-4-29V-19.5H2M7-29V-19.5H13M18-24.25a4.5 4.75 0 1 0 9 0a4.5 4.75 0 1 0-9 0";

/** The light a scene sits in. */
export function halo(
  color: Paint,
  cx = 140,
  cy = 100,
  rx = 135,
  ry = 92,
  opacity = 0.5,
): Node {
  return ellipse(cx, cy, rx, ry, { fill: glow(color, opacity) });
}

/** What a thing standing on the ground casts under it. */
export function shade(
  cx: number,
  cy: number,
  rx: number,
  ry = 5,
  opacity = 0.42,
): Node {
  return ellipse(cx, cy, rx, ry, { fill: paint.black, opacity });
}

export function star(
  x: number,
  y: number,
  reach = 4,
  fill: Paint = paint.lit,
  opacity = 0.8,
): Node {
  const [top, right, foot, left] = [y - reach, x + reach, y + reach, x - reach];
  return path(
    `M${x} ${top}Q${x} ${y} ${right} ${y}Q${x} ${y} ${x} ${foot}Q${x} ${y} ${left} ${y}Q${x} ${y} ${x} ${top}Z`,
    { fill, opacity },
  );
}

export function litWindow(x: number, y: number, width = 13, height = 16): Art {
  return [
    rect(x, y, width, height, { rx: 1.5, fill: fade(paint.lit, paint.litD) }),
    path(
      `M${x + width / 2} ${y}V${y + height}M${x} ${y + height / 2}H${x + width}`,
      { stroke: paint.mullion, strokeWidth: 1.4 },
    ),
  ];
}

/** A moth: what lives in a place nobody has used yet. */
export function moth(x: number, y: number, scale = 1, turn = 0): Node {
  return group(
    `translate(${x} ${y}) rotate(${turn}) scale(${scale})`,
    path("M0 0C-5-11-17-12-18-5-18 2-8 5 0 3Z", { fill: paint.paperS }),
    path("M0 0C5-11 17-12 18-5 18 2 8 5 0 3Z", { fill: paint.paper }),
    path("M-1 2C-7 4-10 9-7 11-3 12 0 7 0 4M1 2C7 4 10 9 7 11 3 12 0 7 0 4", {
      fill: paint.paperD,
    }),
    circle(-11, -4, 2, { fill: paint.rust }),
    circle(11, -4, 2, { fill: paint.rust }),
    line("M0-3V9", paint.rustD, 3.4),
    line("M-1-4Q-3-9-6-10M1-4Q3-9 6-10", paint.paperD, 1.1),
  );
}

/**
 * The missing piece: always Frapp's gold, always a dashed outline, and holding
 * the + at `x`, `y`. `d` is the outline of the thing that isn't there yet.
 */
export function missing(d: string, x: number, y: number, r = 11): Art {
  const arm = r * 0.42;
  return [
    line(d, paint.gold, 2, {
      fill: paint.gold,
      fillOpacity: 0.07,
      strokeDasharray: "5 5",
    }),
    {
      shape: "g",
      attributes: {},
      plus: true,
      children: [
        circle(x, y, r, { fill: paint.gold }),
        line(
          `M${x - arm} ${y}H${x + arm}M${x} ${y - arm}V${y + arm}`,
          paint.ink,
          2.2,
        ),
      ],
    },
  ];
}

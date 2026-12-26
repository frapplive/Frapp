import { clamp, lerp, once, seeded, TAU } from "../draw/maths";
import { box, cut, lobes, sheet } from "../draw/paper";
import type { Point, Stage } from "../draw/stage";
import type { Parts } from "../scene-parts";
import { isOn } from "./waking";

/** The lamp posts, nearest the house first: how far from you, and how far out from the path. */
const POSTS = [
  { z: -14, out: 99.5 },
  { z: -140, out: 104 },
  { z: -236, out: 104 },
] as const;
/** How far out from the path the nearest pair goes, with their feet, and where they stand. */
export const STREET = { half: POSTS[2].out + 3, z: POSTS[2].z } as const;
/** The line on the posts their lights hang from. */
const WIRE = 147;
/** The pole a pair of houses share: for each, the post nearest you on the side the other one is. */
export const sharedPole = (house: "left" | "right"): Point => [
  180 + (house === "left" ? 1 : -1) * POSTS[2].out,
  WIRE,
  POSTS[2].z,
];
const SIDES = [-1, 1] as const;
const LEAVES = ["#1f4d54", "#27616a", "#2f7078"] as const;

/** Loose leaves, in two sheets. */
const bough = (
  seed: number,
  count: number,
  spread: number,
): [Path2D, Path2D] => {
  const next = seeded(seed);
  const sheets: [Path2D, Path2D] = [new Path2D(), new Path2D()];
  for (let i = 0; i < count; i++) {
    const angle = next() * TAU;
    const out = Math.sqrt(next()) * spread;
    const x = Math.cos(angle) * out * 1.15;
    const y = Math.sin(angle) * out * 0.8;
    const length = 5 + next() * 5;
    const turn = next() * TAU;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const at = (u: number, v: number): [number, number] => [
      x + u * c - v * s,
      y + u * s + v * c,
    ];
    const path = sheets[(i % 2) as 0 | 1];
    path.moveTo(...at(-length, 0));
    path.quadraticCurveTo(...at(0, -length * 0.62), ...at(length, 0));
    path.quadraticCurveTo(...at(0, length * 0.62), ...at(-length, 0));
  }
  return sheets;
};

const plants = once(() => ({
  crowns: [lobes(46, 44, 10, 31), lobes(50, 48, 11, 32)] as const,
  crownMid: lobes(32, 30, 9, 33, { x: -6, y: -6 }),
  crownTop: lobes(30, 30, 9, 34, { x: 8, y: -10 }),
  trunk: cut("M-3.4 0C-2 -22 -3 -40 -1 -62H2C2 -40 2 -20 4 0Z"),
  left: bough(41, 70, 34),
  right: bough(43, 70, 34),
  low: bough(47, 46, 24),
}));

export function post(stage: Stage, x: number, z: number): void {
  stage.plane(z, () => {
    sheet(stage, box(x - 1.2, 146, 2.4, 86), "#1c1430", 0.8, 0.1);
    sheet(stage, box(x - 2.4, 143.4, 4.8, 3, 1), "#1c1430", 0.6, 0.1);
    sheet(stage, box(x - 3, 229.6, 6, 3, 1), "#1c1430", 0.6, 0.1);
  });
}

/** The pair of posts by the porch, drawn with the house so its steps cover their feet. */
export function porchPosts(parts: Parts): void {
  const { stage } = parts;
  for (const side of SIDES) {
    const up = lit(parts, side);
    if (!up) continue;
    stage.ctx.save();
    stage.ctx.globalAlpha *= up;
    post(stage, 180 + side * POSTS[0].out, POSTS[0].z);
    stage.ctx.restore();
  }
}

function tree(stage: Stage, x: number, z: number, which: 0 | 1, size: number) {
  const { crowns, crownMid, crownTop, trunk } = plants();
  const { ctx } = stage;
  stage.plane(z, () => {
    ctx.translate(x, 232);
    ctx.scale(size, size);
    sheet(stage, trunk, "#2a1c33", 1);
    ctx.translate(Math.sin(stage.time * 0.6 + which) * 0.7, -78);
    sheet(stage, crowns[which], LEAVES[0], 2, 0);
    ctx.translate(-10, -4);
    sheet(stage, crownMid, LEAVES[1], 1.4, 0);
    ctx.translate(20, -6);
    sheet(stage, crownTop, LEAVES[2], 1.4, 0);
  });
}

/** One string of lights, from a post to the next one nearer you. */
function lights(parts: Parts, side: -1 | 1, n: 0 | 1): void {
  const { stage } = parts;
  const { ctx, eye } = stage;
  const { globalAlpha: all } = ctx;
  const from = POSTS[n];
  const to = POSTS[(n + 1) as 1 | 2];
  const at = (u: number) =>
    [
      180 + side * lerp(from.out, to.out, u),
      WIRE +
        Math.sin(u * Math.PI) * 11 +
        Math.sin(stage.time * 0.9 + u * 3 + n) * 0.4,
      lerp(from.z, to.z, u),
    ] as const;
  const seen = (u: number) => at(u)[2] > eye.z + 9;

  ctx.strokeStyle = "#120c1e";
  for (let i = 0; i < 24 && seen((i + 1) / 24); i++) {
    const [x0, y0, scale] = stage.project(at(i / 24));
    const [x1, y1] = stage.project(at((i + 1) / 24));
    ctx.lineWidth = 0.5 * scale;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  for (let i = 1; i < 7 && seen(i / 7); i++) {
    const [x, y, z] = at(i / 7);
    const [cx, cy, scale] = stage.project([x, y + 1.3, z]);
    const radius = 9 * scale;
    /** How far out from the house it hangs. */
    const out = (n * 6 + i) / 12;
    ctx.save();
    ctx.globalAlpha = all * clamp((z - eye.z - 9) / 16);
    if (side < 0 ? isOn(parts, "left", 1 - out) : isOn(parts, "right", out)) {
      ctx.fillStyle = stage.radial(
        cx,
        cy,
        radius,
        "rgba(255,205,120,.55)",
        "rgba(255,190,100,.12)",
        "rgba(255,190,100,0)",
      );
      ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
      stage.dot(cx, cy, 1.5 * scale, "#fff0c4");
    } else stage.dot(cx, cy, 1.4 * scale, "#5d4f70");
    ctx.restore();
  }
}

/**
 * How much of the posts and their lights is up on each side. On a computer the
 * ones on the left would come in behind the words as you go up to the porch.
 */
export function lit({ state }: Parts, side: -1 | 1): number {
  const beside = (state.left.street ?? state.frame).left > 0;
  return side < 0 && beside ? 1 - clamp(state.porch) : 1;
}

/** The trees, the lights over the path, and leaves close to the eye, as far as there is room for them. */
export function garden(parts: Parts, leafy: number): void {
  const { stage, state } = parts;
  const { ctx, eye } = stage;
  const { pair } = state.setting;
  if (pair !== "right") tree(stage, 6, -46, 0, 1);
  if (pair !== "left") tree(stage, 356, -52, 1, 1.06);
  for (const n of [0, 1, 2] as const)
    for (const side of SIDES) {
      const up = lit(parts, side);
      if (!up) continue;
      ctx.save();
      ctx.globalAlpha *= up;
      if (n) post(stage, 180 + side * POSTS[n].out, POSTS[n].z);
      if (n < 2) lights(parts, side, n as 0 | 1);
      ctx.restore();
    }
  if (!leafy) return;

  ctx.save();
  ctx.globalAlpha *= leafy;
  const { left, right, low } = plants();
  const sway = Math.sin(stage.time * 0.7) * 1.4;
  /** Leaves keep to the edges of the screen, however wide it is. */
  const nearest = (z: number) => stage.scaleAt(Math.max(z, eye.z + 8));
  const across = (z: number, side: -1 | 1, x: number) => {
    const scale = nearest(z);
    return side < 0
      ? Math.min(x, eye.x - (stage.centre + 4) / scale)
      : Math.max(x, eye.x + (stage.width - stage.centre + 4) / scale);
  };
  const up = (z: number, y: number) =>
    Math.min(y, eye.y - (eye.level - 34) / nearest(z));
  const leaves = (
    z: number,
    x: number,
    y: number,
    [back, front]: readonly [Path2D, Path2D],
    [dark, light]: readonly [string, string],
    lift: number,
  ) =>
    stage.plane(z, () => {
      ctx.translate(x, y);
      sheet(stage, back, dark, lift);
      sheet(stage, front, light, 1.6);
    });
  const high = ["#143138", "#1d454c"] as const;
  const deep = ["#10272e", "#183b42"] as const;
  leaves(
    -300,
    across(-300, -1, 108) + sway * 0.4,
    up(-300, 78),
    left,
    high,
    2.2,
  );
  leaves(-286, across(-286, -1, 92) + sway * 0.3, 226, low, deep, 2);
  // On a computer this side has nothing over it for them to be the edge of.
  if (!stage.beside) {
    leaves(
      -318,
      across(-318, 1, 252) - sway * 0.5,
      up(-318, 72),
      right,
      high,
      2.2,
    );
    leaves(
      -296,
      across(-296, 1, 272) - sway * 0.3,
      230,
      [low[1], low[0]],
      deep,
      2,
    );
  }
  ctx.restore();
}

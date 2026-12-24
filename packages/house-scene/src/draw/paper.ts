import { PAPER } from "./colours";
import { TAU, seeded } from "./maths";
import type { Stage } from "./stage";

/** A shape from SVG path data. */
export const cut = (d: string): Path2D => new Path2D(d);

export function box(
  x: number,
  y: number,
  width: number,
  height: number,
  corner = 0,
): Path2D {
  const path = new Path2D();
  if (!corner) path.rect(x, y, width, height);
  // An Android WebView from before 2022 has no `roundRect`, whatever the types say.
  else if (typeof path.roundRect === "function")
    path.roundRect(x, y, width, height, corner);
  else {
    const r = Math.min(corner, width / 2, height / 2);
    path.moveTo(x + r, y);
    path.arcTo(x + width, y, x + width, y + height, r);
    path.arcTo(x + width, y + height, x, y + height, r);
    path.arcTo(x, y + height, x, y, r);
    path.arcTo(x, y, x + width, y, r);
    path.closePath();
  }
  return path;
}

/** The shadow a sheet drops, nearest first: how far it has moved on, and how dark it is. */
const SHADOW = [
  [0.4, 0.8, 0.17],
  [0.35, 0.8, 0.12],
  [0.35, 0.9, 0.08],
] as const;

/**
 * A sheet of paper: its shadow on what is behind it, its face, and its cut
 * edge catching the light. `lift` is how far off it stands.
 */
export function sheet(
  { ctx }: Stage,
  shape: Path2D,
  fill: string | CanvasGradient,
  lift = 1.2,
  edge = 0.13,
): void {
  if (lift) {
    const alpha = ctx.globalAlpha;
    ctx.save();
    ctx.fillStyle = PAPER.shadow;
    for (const [across, down, dark] of SHADOW) {
      ctx.translate(lift * across, lift * down);
      ctx.globalAlpha = alpha * dark;
      ctx.fill(shape);
    }
    ctx.restore();
  }
  ctx.fillStyle = fill;
  ctx.fill(shape);
  if (edge) {
    ctx.strokeStyle = `rgba(255,238,214,${edge})`;
    ctx.lineWidth = 0.55;
    ctx.stroke(shape);
  }
}

/** Leaves, a bush or a tree's crown: a ring of lobes round a middle. */
export function lobes(
  width: number,
  height: number,
  count: number,
  seed: number,
  { x = 0, y = 0, flat = false } = {},
): Path2D {
  const next = seeded(seed);
  const path = new Path2D();
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU;
    const size = 0.42 + next() * 0.16;
    const cx = x + Math.cos(angle) * width * (1 - size * 0.6);
    const cy = y + Math.sin(angle) * height * (1 - size * 0.6);
    // A bush sits on the grass, so it has no lobes underneath.
    if (flat && cy > y + height * 0.35) continue;
    path.moveTo(cx + width * size, cy);
    path.ellipse(cx, cy, width * size, height * size, 0, 0, TAU);
  }
  path.moveTo(x + width * 0.7, y);
  path.ellipse(x, y, width * 0.7, height * 0.72, 0, 0, TAU);
  return path;
}

const GRAIN = 220;

/** The tooth of the paper, laid over everything. */
export function grainTile(): HTMLCanvasElement {
  const tile = document.createElement("canvas");
  tile.width = tile.height = GRAIN;
  const ctx = tile.getContext("2d");
  if (!ctx) return tile;
  const image = ctx.createImageData(GRAIN, GRAIN);
  const next = seeded(9);
  for (let i = 0; i < image.data.length; i += 4) {
    const value = next() * 255;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = value;
    image.data[i + 3] = 19;
  }
  ctx.putImageData(image, 0, 0);
  ctx.globalAlpha = 0.1;
  for (let i = 0; i < 90; i++) {
    ctx.strokeStyle = next() > 0.5 ? "#fff" : "#000";
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    const x = next() * GRAIN;
    const y = next() * GRAIN;
    const angle = next() * TAU;
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(
      x + Math.cos(angle) * 8,
      y + Math.sin(angle) * 8,
      x + Math.cos(angle + 0.6) * 16,
      y + Math.sin(angle + 0.6) * 16,
    );
    ctx.stroke();
  }
  return tile;
}

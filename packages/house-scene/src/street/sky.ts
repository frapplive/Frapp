import { fade } from "../draw/colours";
import { TAU, once, seeded } from "../draw/maths";
import { box, sheet } from "../draw/paper";
import type { Parts } from "../scene-parts";

const DUSK = ["#17122b", "#2c2150", "#573259", "#8f4e4a", "#c07a55"];
/** The light round the moon, widest first. */
const HALO = [
  [104, "#ffffff", 0.035],
  [76, "#ffe9bd", 0.055],
  [52, "#ffe2a6", 0.09],
] as const;
const CRATERS = [
  [-9, -7, 6],
  [8, 5, 8],
  [-5, 12, 4],
] as const;

/** How far the hills go each way: past the edges of the widest window. */
const FAR = { left: -3000, right: 3000 };

/** One hill after another along `y`, from `from` until past `to`. */
function hills(
  path: Path2D,
  next: () => number,
  y: number,
  height: number,
  from: number,
  to: number,
): void {
  for (let x = from; x < to;) {
    const width = 90 + next() * 150;
    const rise = height * (0.4 + next() * 0.9);
    path.quadraticCurveTo(
      x + width / 2,
      y - rise * 2,
      x + width,
      y - next() * height * 0.25,
    );
    x += width;
  }
}

const hill = (y: number, height: number, seed: number): Path2D => {
  const path = new Path2D();
  path.moveTo(FAR.left, 400);
  path.lineTo(FAR.left, y);
  hills(path, seeded(seed + 1), y, height, FAR.left, -1140);
  // The ones a phone sees are the same whatever is beside them.
  path.lineTo(-900, y);
  hills(path, seeded(seed), y, height, -900, FAR.right);
  path.lineTo(FAR.right, 400);
  path.closePath();
  return path;
};

const wood = (
  seed: number,
  from: number,
  to: number,
  y: number,
  height: number,
  gap: number,
): Path2D => {
  const next = seeded(seed);
  const path = new Path2D();
  for (let x = from; x < to; x += gap * (0.6 + next() * 0.8)) {
    // The near trees leave the house in the clear.
    if (x > 30 && x < 330 && gap < 40) continue;
    const tall = height * (0.6 + next() * 0.7);
    const wide = tall * (0.42 + next() * 0.2);
    path.moveTo(x - wide, y);
    path.quadraticCurveTo(x - wide * 1.1, y - tall * 0.6, x, y - tall);
    path.quadraticCurveTo(x + wide * 1.1, y - tall * 0.6, x + wide, y);
    path.closePath();
  }
  path.rect(from, y - 3, to - from, 60);
  return path;
};

const cloud = (x: number, y: number, width: number): Path2D => {
  const path = new Path2D();
  const puff = width * 0.13;
  path.moveTo(x - width / 2, y);
  path.arc(x - width * 0.28, y - puff * 0.5, puff, Math.PI, TAU * 0.98);
  path.arc(x - width * 0.02, y - puff * 0.9, puff * 1.5, Math.PI, TAU * 0.98);
  path.arc(x + width * 0.26, y - puff * 0.4, puff * 0.95, Math.PI, TAU);
  path.lineTo(x + width / 2, y);
  path.quadraticCurveTo(x, y + puff * 0.35, x - width / 2, y);
  return path;
};

const land = once(() => ({
  far: hill(168, 24, 3),
  mid: hill(182, 20, 11),
  wood: wood(5, -700, 1100, 196, 62, 46),
  trees: wood(8, -420, 800, 206, 88, 38),
  clouds: [
    cloud(80, 8, 210),
    cloud(330, -44, 170),
    cloud(-60, -70, 190),
    cloud(250, 60, 150),
  ],
}));

/** The evening behind the house, from the sky to the nearest trees. */
export function sky({ stage, state }: Parts): void {
  const { ctx, eye, unit, width } = stage;
  const horizon = eye.level;
  ctx.fillStyle = stage.linear(
    0,
    Math.min(0, horizon - 460),
    0,
    horizon,
    ...DUSK,
  );
  ctx.fillRect(0, 0, width, Math.max(horizon + 2, 0));
  moon();
  stars();

  const { far, mid, wood: woods, trees, clouds } = land();
  stage.plane(900, () => sheet(stage, far, "#6d4562", 3, 0.1));
  stage.plane(640, () => {
    ctx.translate(Math.sin(stage.time * 0.05) * 30, 0);
    clouds.forEach((shape, i) =>
      sheet(stage, shape, i % 2 ? "#b2706a" : "#94597a", 3, 0.12),
    );
  });
  stage.plane(520, () => sheet(stage, mid, "#46305c", 3, 0.1));
  stage.plane(240, () => sheet(stage, woods, "#33305a", 2.4, 0.08));
  stage.plane(110, () => sheet(stage, trees, "#26495a", 2, 0.08));

  function moon() {
    const x = width * 0.86 - (eye.x - 180) * 0.25;
    const y = horizon - Math.min(292 * unit, horizon - 86);
    const size = unit * (1 + state.walk * 0.1);
    for (const [radius, colour, alpha] of HALO)
      stage.dot(x, y, radius * size, fade(colour, alpha));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    sheet(stage, box(-28, -28, 56, 56, 28), "#f6e3b4", 2);
    for (const [cx, cy, radius] of CRATERS)
      stage.dot(cx, cy, radius, "rgba(190,140,90,.16)");
    ctx.restore();
  }

  function stars() {
    const next = seeded(77);
    ctx.save();
    for (let i = 0; i < 46; i++) {
      const x = next() * width;
      const y = next() * horizon * 0.62;
      const shine = 0.25 + 0.5 * Math.abs(Math.sin(stage.time * 0.7 + i * 1.7));
      const radius = 0.5 + next() * 0.8;
      ctx.globalAlpha = shine * (1 - y / (horizon * 0.7));
      stage.dot(x, y, radius, "#fff3d6");
    }
    ctx.restore();
  }
}

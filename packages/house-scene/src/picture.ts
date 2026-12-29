import { isInside, leafy } from "./camera";
import { PAPER, fade } from "./draw/colours";
import { clamp, ease, lerp, span } from "./draw/maths";
import { grainTile } from "./draw/paper";
import type { Stage } from "./draw/stage";
import { room } from "./room/room";
import type { Parts } from "./scene-parts";
import { DUSK } from "./stands";
import { garden } from "./street/garden";
import { ground } from "./street/ground";
import { doorway, front, house } from "./street/front";
import { sky } from "./street/sky";

const DARK = "#0b0614";

/** One picture of wherever you are standing. */
export function picture(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx, width, height } = stage;
  const inside = isInside(parts);
  if (inside) {
    room(parts);
    if (state.walk < 1) front(parts);
    // Dim until its lights are up.
    ctx.fillStyle = fade(
      DARK,
      0.26 * (1 - state.light) * ease.soft(span(state.walk, 0.64, 1)),
    );
    ctx.fillRect(0, 0, width, height);
  } else {
    sky(parts);
    ground(parts);
    house(parts);
    garden(parts, leafy(parts));
    if (state.flood > 0) flood(parts);
  }
  shade(parts, inside);
  if (!state.setting.pair) edges(parts);

  stage.grain ??= grainTile();
  const tooth = ctx.createPattern(stage.grain, "repeat");
  if (tooth) {
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = tooth;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  if (state.before > 0 && stage.before) {
    ctx.save();
    ctx.globalAlpha = clamp(state.before);
    ctx.drawImage(stage.before, 0, 0, width, height);
    ctx.restore();
  } else stage.before = null;
}

/** Darker at its edges than in its middle, but no longer once the light of the house fills it. */
function edges({ stage, state }: Parts): void {
  const { ctx, width, height } = stage;
  const { flood: lights } = state;
  const filled = lights && lights * span(stage.scaleAt(0) / stage.unit, 4, 14);
  const dark = ctx.createRadialGradient(
    stage.centre,
    height * 0.4,
    height * 0.25,
    stage.centre,
    height * 0.42,
    height * 0.72,
  );
  dark.addColorStop(0, "rgba(8,4,16,0)");
  dark.addColorStop(1, fade("#080410", 0.5 * (1 - filled)));
  ctx.fillStyle = dark;
  ctx.fillRect(0, 0, width, height);
}

/** How much of the picture the dark takes at the words' own line, after the shortest fade and the longest, and under their first letters. */
const DIMS = { line: [0.62, 0.8], words: 0.86 } as const;
/** From the line they start at to their first letters, in points. */
const LETTERS = 10;
/** The same at the side of the words: how far into the picture it reaches, in points. */
const REACH = 150;
/** How far the fade reaches up from that line at most: longer than this it is a dark room. */
const LONGEST = 74;

/**
 * The dark the words are read on. It is part of the picture, so it moves with
 * it, and it starts under what there is to see: a long fade where there is
 * floor or lawn to spare, a short one where there isn't.
 */
function shade({ stage, state }: Parts, inside: boolean): void {
  const { ctx, width, height } = stage;
  const { walk, foot, setting } = state;
  const frame = inside ? state.frame : (state.left.words ?? state.frame);
  const alpha = inside
    ? ease.soft(span(walk, 0.64, 0.96))
    : 1 - ease.soft(span(walk + state.dash, 0, 0.24));
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const { ground } = PAPER;
  if (inside && setting.far) pool(stage, height - frame.bottom);
  else if (frame.left > 0) {
    // Words down the left, on a computer. It lifts all the way across them, so
    // the picture goes on behind them and has no edge at their side.
    const words = frame.left;
    const across = words + REACH;
    ctx.globalAlpha *= setting.shade ?? 1;
    ctx.fillStyle = stage.linear(
      0,
      0,
      across,
      0,
      [0, fade(ground, 0.9)],
      [(words * 0.5) / across, fade(ground, 0.82)],
      [words / across, fade(ground, 0.5)],
      [lerp(words, across, 0.5) / across, fade(ground, 0.17)],
      [1, fade(ground, 0)],
    );
    ctx.fillRect(0, 0, across, height);
  } else {
    const words = height - frame.bottom;
    const spare = words - (inside ? foot.room : foot.outside);
    const lead = clamp(spare, DUSK, LONGEST);
    const line = lerp(...DIMS.line, span(lead, DUSK, LONGEST));
    const from = words - lead;
    const deep = Math.max(140, height - from);
    ctx.fillStyle = stage.linear(
      0,
      from,
      0,
      from + deep,
      [0, fade(ground, 0)],
      [lead / 2 / deep, fade(ground, line * 0.42)],
      [lead / deep, fade(ground, line)],
      [(lead + LETTERS) / deep, fade(ground, DIMS.words)],
      [1, fade(ground, 0.97)],
    );
    // To the foot of the screen, also when the words are taller than it.
    ctx.fillRect(0, from, width, height - from);
  }
  ctx.restore();
}

/** On a floor seen from far back: how far over the words' line the dark starts, how far under it the pool's middle is, how far that goes to each side, and how flat it lies. */
const POOL = { over: 60, under: 90, half: 430, flat: 0.42 } as const;

/** The dark on a floor seen from far back, darkest in a pool round the middle, where the words are. */
function pool(stage: Stage, words: number): void {
  const { ctx, width, height, centre } = stage;
  const { ground } = PAPER;
  const from = words - POOL.over;
  ctx.fillStyle = stage.linear(
    0,
    from,
    0,
    height,
    fade(ground, 0),
    fade(ground, 0.62),
    fade(ground, 0.97),
  );
  ctx.fillRect(0, from, width, height);
  const half = Math.min(width * 0.5, POOL.half);
  ctx.translate(centre, words + POOL.under);
  ctx.scale(1, POOL.flat);
  ctx.fillStyle = stage.radial(
    0,
    0,
    half,
    [0.4, fade(ground, 0.94)],
    [1, fade(ground, 0)],
  );
  ctx.fillRect(-half, -half, half * 2, half * 2);
}

/**
 * The light of the house, in its doorway, as a member signing back in comes up
 * to it and goes in. It is no more than the doorway holds, so it is the door
 * coming nearer that fills the screen with it. It stays until the app is there,
 * low and high as a fire is: a member's room is full, and nothing here knows
 * with whom, so what is behind can no more than be made out in it.
 */
function flood({ stage, state }: Parts): void {
  const { ctx, width, height } = stage;
  const [x, y, scale] = stage.project([180, 197, 0]);
  const corner = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  const radius = Math.min(corner, 40 * scale);
  // It spills out over the step, until you are in it.
  const spill = 0.55 * state.flood * (1 - span(scale / stage.unit, 6, 16));
  if (spill > 0)
    stage.glow(
      x,
      y,
      74 * scale,
      fade("#ffce7a", spill),
      fade("#e58a3a", spill * 0.34),
      fade("#e58a3a", 0),
    );
  stage.through(0, doorway(), () => {
    ctx.globalAlpha = (0.9 + 0.03 * Math.sin(stage.time * 2.3)) * state.flood;
    ctx.fillStyle = stage.radial(
      x,
      y,
      radius,
      [0, "#fff1cf"],
      [0.22, "#ffd68c"],
      [0.52, "#dd9450"],
      [0.8, "#93525a"],
      [1, "#4a2b52"],
    );
    ctx.fillRect(0, 0, width, height);
  });
}

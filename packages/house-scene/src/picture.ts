import { isInside, isSmall } from "./camera";
import { PAPER, fade } from "./draw/colours";
import { clamp, ease, lerp, once, span } from "./draw/maths";
import { grainTile } from "./draw/paper";
import { room } from "./room/room";
import type { Parts } from "./scene-parts";
import { garden } from "./street/garden";
import { ground } from "./street/ground";
import { house } from "./street/front";
import { sky } from "./street/sky";

const grain = once(grainTile);
const DARK = "#0b0614";

/** One picture of wherever you are standing. */
export function picture(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx, width, height } = stage;
  const inside = isInside(parts);
  if (inside) {
    room(parts);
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
    garden(parts, isSmall(parts));
  }
  shade(parts, inside);

  const edges = ctx.createRadialGradient(
    stage.centre,
    height * 0.4,
    height * 0.25,
    stage.centre,
    height * 0.42,
    height * 0.72,
  );
  edges.addColorStop(0, "rgba(8,4,16,0)");
  edges.addColorStop(1, "rgba(8,4,16,.5)");
  ctx.fillStyle = edges;
  ctx.fillRect(0, 0, width, height);

  const tooth = ctx.createPattern(grain(), "repeat");
  if (tooth) {
    ctx.save();
    ctx.globalCompositeOperation = "overlay";
    ctx.fillStyle = tooth;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  if (state.flood > 0) flood(parts);
  if (state.veil > 0) {
    ctx.fillStyle = fade(PAPER.ground, clamp(state.veil));
    ctx.fillRect(0, 0, width, height);
  }
}

/** The dark the words are read on. It is part of the picture, so it moves with it. */
function shade({ stage, state }: Parts, inside: boolean): void {
  const { ctx, width, height } = stage;
  const { frame, walk, snug } = state;
  const alpha = inside
    ? ease.soft(span(walk, 0.64, 0.96))
    : 1 - ease.soft(span(walk + state.dash, 0, 0.24));
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const { ground } = PAPER;
  if (frame.left > 0) {
    // Words down the left, on a computer.
    const across = frame.left + 200;
    ctx.fillStyle = stage.linear(
      0,
      0,
      across,
      0,
      [0, fade(ground, 0.86)],
      [0.4, fade(ground, 0.86)],
      [0.66, fade(ground, 0.5)],
      [1, fade(ground, 0)],
    );
    ctx.fillRect(0, 0, across, height);
  } else {
    const words = height - frame.bottom;
    const from = words - (inside ? lerp(56, 14, snug) : 74);
    const deep = Math.max(140, height - from);
    ctx.fillStyle = stage.linear(
      0,
      from,
      0,
      from + deep,
      [0, fade(ground, 0)],
      ...(inside
        ? ([
            [34 / deep, fade(ground, 0.5)],
            [72 / deep, fade(ground, 0.88)],
          ] as const)
        : ([[Math.min(0.9, 100 / deep), fade(ground, 0.82)]] as const)),
      [1, fade(ground, 0.97)],
    );
    ctx.fillRect(0, from, width, height);
  }
  ctx.restore();
}

/** The light in the doorway, coming out to meet a member who is signing back in. */
function flood({ stage, state }: Parts): void {
  const { ctx, width, height } = stage;
  const [x, y] = stage.project([180, 196, 0]);
  const late = span(state.flood, 0.35, 0.9);
  ctx.save();
  ctx.globalAlpha = clamp(state.flood * 1.6);
  ctx.fillStyle = stage.radial(
    x,
    y,
    lerp(20, height * 1.05, state.flood),
    [0, "#fff1cf"],
    [0.16, "rgba(255,214,140,.97)"],
    [0.42, fade("#c9743f", lerp(0.7, 1, late))],
    [0.72, fade("#4b3b86", lerp(0.6, 1, late))],
    [1, fade("#1c1530", lerp(0.4, 1, late))],
  );
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

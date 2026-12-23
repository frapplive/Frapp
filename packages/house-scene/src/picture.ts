import { mixHex } from "@repo/color";
import { isInside, leafy } from "./camera";
import { PAPER, fade } from "./draw/colours";
import { clamp, ease, lerp, span } from "./draw/maths";
import { grainTile } from "./draw/paper";
import { room } from "./room/room";
import type { Parts } from "./scene-parts";
import { garden } from "./street/garden";
import { ground } from "./street/ground";
import { front, house } from "./street/front";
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

  stage.grain ??= grainTile();
  const tooth = ctx.createPattern(stage.grain, "repeat");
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
  const { walk, short } = state;
  const frame = inside ? state.frame : (state.left.words ?? state.frame);
  const alpha = inside
    ? ease.soft(span(walk, 0.64, 0.96))
    : 1 - ease.soft(span(walk + state.dash, 0, 0.24));
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const { ground } = PAPER;
  if (frame.left > 0) {
    // Words down the left, on a computer.
    const across = frame.left + 220;
    ctx.fillStyle = stage.linear(
      0,
      0,
      across,
      0,
      [0, fade(ground, 0.86)],
      [frame.left / across, fade(ground, 0.86)],
      [(frame.left + 90) / across, fade(ground, 0.46)],
      [1, fade(ground, 0)],
    );
    ctx.fillRect(0, 0, across, height);
  } else {
    const words = height - frame.bottom;
    // Where little is left free, less of it is given up to the dark.
    const little = (words - frame.top) * 0.35;
    const lead = inside
      ? lerp(clamp(little, 40, 56), 14, short)
      : clamp(little, 40, 74);
    const from = words - lead;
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
        : ([
            [Math.min(0.9, (lead * 1.35) / deep), fade(ground, 0.82)],
          ] as const)),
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
  const corner = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  ctx.save();
  ctx.globalAlpha = clamp(state.flood * 1.6);
  ctx.fillStyle = stage.radial(
    x,
    y,
    lerp(20, corner, state.flood),
    [0, "#fff1cf"],
    [0.16, fade("#ffd68c", lerp(0.97, 1, late))],
    [0.42, fade(mixHex("#c9743f", "#dd9450", late), lerp(0.7, 1, late))],
    [0.72, fade(mixHex("#4b3b86", "#93525a", late), lerp(0.6, 1, late))],
    [1, fade(mixHex("#1c1530", "#4a2b52", late), lerp(0.4, 1, late))],
  );
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

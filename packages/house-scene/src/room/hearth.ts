import { mixHex } from "@repo/color";
import { PAPER } from "../draw/colours";
import { crest } from "../draw/crest";
import { TAU, clamp, ease, once } from "../draw/maths";
import { box, cut, sheet } from "../draw/paper";
import type { Stage } from "../draw/stage";
import type { Parts } from "../scene-parts";
import { ROOM } from "./place";

const MANTEL = 165;
/** Tongues of flame, the biggest at the back: colour, half its width, its height, and where in its flicker it is. */
const FLAMES = [
  ["#b4452e", 19, 24, 0],
  ["#e58a3a", 14, 18, 1.3],
  ["#ffd27a", 8, 11, 2.4],
] as const;

const shapes = once(() => ({
  opening: cut("M158 222V192a22 14 0 0 1 44 0V222Z"),
  cup: cut(
    "M209.5 165h8v-1.6h-2.6v-2.4c3-.8 4-3 4-6.4h-10.8c0 3.4 1 5.6 4 6.4v2.4h-2.6Z",
  ),
}));

/** The fire, and what stands on the shelf over it. */
export function hearth(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx } = stage;
  const { opening, cup } = shapes();
  stage.plane(ROOM.back - 6, () => {
    sheet(stage, box(146, 170, 68, 52), PAPER.trim, 2.2, 0.2);
    ctx.fillStyle = "#1a0f1c";
    ctx.fill(opening);
    ctx.save();
    ctx.clip(opening);
    for (const flame of FLAMES) fire(stage, flame);
    ctx.fillStyle = "#4a2a2a";
    ctx.fillRect(164, 218, 32, 4);
    ctx.restore();
    sheet(stage, box(140, 165, 80, 6, 1), "#ded1e2", 2, 0.25);

    /** Something set down on the shelf at `x`. */
    const stand = (x: number, size: number, draw: () => void) => {
      if (size <= 0) return;
      ctx.save();
      ctx.translate(x, MANTEL);
      ctx.scale(size, size);
      ctx.translate(-x, -MANTEL);
      draw();
      ctx.restore();
    };
    const up = (from: number) =>
      stage.reduced ? 1 : ease.back(clamp((state.mantel - from) / 0.5));
    if (state.mantel > 0.01) {
      stand(152, up(0), () =>
        (
          [
            [149, 9],
            [156, 6.5],
          ] as const
        ).forEach(([x, tall], i) => {
          sheet(
            stage,
            box(x - 1.6, MANTEL - tall, 3.2, tall),
            PAPER.cream,
            0.5,
          );
          ctx.fillStyle = PAPER.warm;
          ctx.beginPath();
          ctx.ellipse(
            x,
            162.6 - tall,
            0.9,
            2.1 + Math.sin(stage.time * 8 + i) * 0.25,
            0,
            0,
            TAU,
          );
          ctx.fill();
        }),
      );
      stand(213.5, up(0.3), () => sheet(stage, cup, PAPER.gold, 0.6, 0.2));
    }
    if (state.letter > 0.01) letter(parts);

    // Frapp's crest, over every fire.
    sheet(
      stage,
      box(173, 151, 14, 14, 7),
      mixHex("#b3954a", PAPER.gold, 0.3 + state.light * 0.7),
      0.8,
      0.2,
    );
    ctx.save();
    ctx.translate(180 - 4.9, 158 - 5);
    crest(stage, 9.8);
    ctx.restore();
  });
}

function fire(
  { ctx, time }: Stage,
  [colour, half, tall, phase]: (typeof FLAMES)[number],
): void {
  const t = time * 5 + phase;
  const a = Math.sin(t) * 2.2;
  const b = Math.sin(t * 1.37 + 1) * 1.8;
  const [x, y] = [180, 223];
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x - half, y);
  ctx.bezierCurveTo(
    x - half * 1.05,
    y - tall * 0.6,
    x - half * 0.5 + a,
    y - tall * 0.55,
    x - half * 0.38 + b,
    y - tall * 0.98,
  );
  ctx.quadraticCurveTo(x - half * 0.1, y - tall * 0.55, x + a, y - tall * 1.28);
  ctx.quadraticCurveTo(
    x + half * 0.2,
    y - tall * 0.6,
    x + half * 0.45 + a,
    y - tall * 0.9,
  );
  ctx.bezierCurveTo(
    x + half * 0.6 + b,
    y - tall * 0.4,
    x + half * 1.05,
    y - tall * 0.5,
    x + half,
    y,
  );
  ctx.fill();
}

/** The invite, sealed in the chapter's colour, waiting to be sent. */
function letter({ stage, state }: Parts): void {
  const { ctx } = stage;
  const size = stage.reduced ? 1 : ease.back(state.letter);
  ctx.save();
  ctx.translate(197.4, MANTEL);
  ctx.scale(size, size);
  ctx.rotate(-0.04);
  sheet(stage, box(-6.5, -9.2, 13, 9.2, 0.6), PAPER.card, 0.9, 0.3);
  ctx.strokeStyle = "#b79f78";
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(-6.5, -9);
  ctx.lineTo(0, -3.9);
  ctx.lineTo(6.5, -9);
  ctx.stroke();
  stage.dot(0, -4.1, 1.7, stage.tone(0));
  ctx.restore();
}

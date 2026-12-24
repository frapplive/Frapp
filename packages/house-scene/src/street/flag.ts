import { PAPER, inkOn } from "../draw/colours";
import { box, sheet } from "../draw/paper";
import type { Parts } from "../scene-parts";

const FOLDS = 14;
const WIDE = 36;
const HIGH = 19;
const POLE = 181;
const TOP = 17;
/** How far it comes down where there is no room for it over the porch: out of sight behind the roof. */
const STRUCK = 46;

/** A chapter's house flies its own flag. */
export function flag({ stage, state }: Parts): void {
  const { letters } = state;
  const struck = state.porch * (1 - (state.flies?.at ?? 1));
  if (!letters || struck > 0.99) return;
  const { ctx, time, tone } = stage;
  const blow = (u: number) => u * 5.2 - time * 3.1;
  const wave = (u: number) => Math.sin(blow(u)) * 2.1 * u;
  stage.plane(12, () => {
    ctx.translate(0, struck * STRUCK);
    ctx.fillStyle = PAPER.trimLight;
    ctx.fill(box(179.2, 15, 1.7, 36));
    stage.dot(180, 14.4, 1.9, PAPER.gold);

    const cloth = new Path2D();
    cloth.moveTo(POLE, TOP);
    for (let i = 1; i <= FOLDS; i++) {
      const u = i / FOLDS;
      cloth.lineTo(POLE + WIDE * u, TOP + wave(u) + u * 1.2);
    }
    for (let i = FOLDS; i >= 0; i--) {
      const u = i / FOLDS;
      cloth.lineTo(POLE + WIDE * u, TOP + HIGH + wave(u) + u * 1.2);
    }
    cloth.closePath();

    const colour = tone(0.08);
    sheet(stage, cloth, colour, 1.4, 0.3);
    ctx.save();
    ctx.clip(cloth);
    for (let i = 0; i < FOLDS; i++) {
      const u = i / FOLDS;
      const turn = Math.cos(blow(u));
      ctx.fillStyle =
        turn > 0
          ? `rgba(255,255,255,${0.12 * turn * u})`
          : `rgba(10,4,20,${-0.26 * turn * u})`;
      ctx.fillRect(POLE + WIDE * u, TOP - 9, WIDE / FOLDS + 0.3, 50);
    }
    ctx.restore();

    ctx.fillStyle = inkOn(colour);
    ctx.textAlign = "center";
    stage.fit(letters, 900, letters.length > 2 ? 9 : 11, WIDE - 8);
    ctx.fillText(letters, 199, TOP + HIGH * 0.7 + wave(0.5) + 0.6);
  });
}

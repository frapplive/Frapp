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

/** How far down the wind has the cloth, `u` of the way along it. */
const blow = (u: number, time: number) => u * 5.2 - time * 3.1;
const wave = (u: number, time: number) => Math.sin(blow(u, time)) * 2.1 * u;

/** Its colour, and its letters: their middle and the line they stand on, how big they may be, and how far they reach. */
export const FLAG = {
  shade: 0.08,
  z: 12,
  cloth: { x: POLE, y: TOP - 3, width: WIDE, height: HIGH + 7 },
  letters: {
    x: 199,
    y: (time: number) => TOP + HIGH * 0.7 + wave(0.5, time) + 0.6,
    size: (letters: string) => (letters.length > 2 ? 9 : 11),
    room: WIDE - 8,
  },
} as const;

/** A chapter's house flies its own flag. */
export function flag({ stage, state }: Parts): void {
  const { letters } = state;
  const struck = state.porch * (1 - (state.flies?.at ?? 1));
  if (!letters || struck > 0.99) return;
  const { ctx, time, tone } = stage;
  stage.plane(FLAG.z, () => {
    ctx.translate(0, struck * STRUCK);
    ctx.fillStyle = PAPER.trimLight;
    ctx.fill(box(179.2, 15, 1.7, 36));
    stage.dot(180, 14.4, 1.9, PAPER.gold);

    const cloth = new Path2D();
    cloth.moveTo(POLE, TOP);
    for (let i = 1; i <= FOLDS; i++) {
      const u = i / FOLDS;
      cloth.lineTo(POLE + WIDE * u, TOP + wave(u, time) + u * 1.2);
    }
    for (let i = FOLDS; i >= 0; i--) {
      const u = i / FOLDS;
      cloth.lineTo(POLE + WIDE * u, TOP + HIGH + wave(u, time) + u * 1.2);
    }
    cloth.closePath();

    const colour = tone(FLAG.shade);
    sheet(stage, cloth, colour, 1.4, 0.3);
    // One wash of light and dark across it: folds laid side by side show their seams.
    ctx.fillStyle = stage.linear(
      POLE,
      0,
      POLE + WIDE,
      0,
      ...Array.from({ length: FOLDS + 1 }, (_, i): [number, string] => {
        const u = i / FOLDS;
        const turn = Math.cos(blow(u, time));
        return [
          u,
          turn > 0
            ? `rgba(255,255,255,${0.12 * turn * u})`
            : `rgba(10,4,20,${-0.26 * turn * u})`,
        ];
      }),
    );
    ctx.fill(cloth);

    ctx.fillStyle = inkOn(colour);
    ctx.textAlign = "center";
    const { x, y, size, room } = FLAG.letters;
    stage.fit(letters, 900, size(letters), room);
    ctx.fillText(letters, x, y(time));
  });
}

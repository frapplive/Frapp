import { clamp } from "../draw/maths";
import type { Parts } from "../scene-parts";
import { LETS_GO, type OnTheWall } from "../state";

/** Draws what is up, and for a moment longer what was taken down just now. */
export function hang<Key extends keyof OnTheWall>(
  { stage, state }: Parts,
  key: Key,
  up: OnTheWall[Key] | null,
  draw: (what: OnTheWall[Key], taken: boolean) => void,
): void {
  const { ctx } = stage;
  const taken = state.taken[key];
  if (taken) {
    const gone = clamp((stage.time - taken.at) / LETS_GO);
    if (gone < 1) {
      ctx.save();
      ctx.globalAlpha *= 1 - gone;
      draw(taken.what, true);
      ctx.restore();
    } else delete state.taken[key];
  }
  if (up) draw(up, false);
}

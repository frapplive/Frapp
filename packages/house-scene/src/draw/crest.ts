import { FRAPP_CREST_PATH } from "@repo/theme/crest";
import { PAPER } from "./colours";
import { once } from "./maths";
import { cut } from "./paper";
import type { Stage } from "./stage";

const shape = once(() => cut(FRAPP_CREST_PATH));

/** Frapp's crest, `size` across, its corner where the canvas is. */
export function crest({ ctx }: Stage, size: number): void {
  ctx.save();
  ctx.scale(size / 1024, size / 1024);
  ctx.fillStyle = PAPER.goldInk;
  ctx.fill(shape(), "evenodd");
  ctx.restore();
}

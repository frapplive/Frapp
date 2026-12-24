import { mixHex } from "@repo/color";
import { councilShortName } from "../council-name";
import { PAPER, fade } from "../draw/colours";
import { clamp, ease, lerp, once } from "../draw/maths";
import { box, cut, sheet } from "../draw/paper";
import type { Parts } from "../scene-parts";
import { ARMCHAIR, MIDDLE, ROOM, RUG } from "./place";
import { hang } from "./taken";

const FLOOR = ROOM.floor;
const LEG = "#1d1228";
const POLE = "#231932";

const shapes = once(() => ({
  back: cut("M-24 -42C-25 -52 -8 -54 -5 -44L0 -16V-5H-22Z"),
  seat: cut("M-20 -21H17C21 -21 21 -14 17 -13L16 -5H-20Z"),
  arm: cut(
    "M-14 -27C-14 -32 13 -31 15 -27C18 -21 14 -18 14 -5H8C9 -16 9 -19 5 -20H-14Z",
  ),
}));

/** What comes into the room once the chapter has something to put in it. */
export function furniture(parts: Parts): void {
  const { stage, state } = parts;
  const { tone } = stage;
  if (state.rug > 0.01) rug(parts);
  // Up close to the wall they would be a chair's back and half a lampshade: they are moved aside.
  const aside = 1 - ease.soft(state.close?.at ?? 0);
  if (state.lamp * aside > 0.01) lamp(parts, 226, aside);
  hang(parts, "council", state.council, (name) =>
    councilFlag(parts, name, aside),
  );
  const drawnUp = state.chairs * aside;
  if (drawnUp > 0.01) {
    const out = ARMCHAIR.out + (1 - ease.out(drawnUp)) * 96;
    chair(parts, MIDDLE - out, 1, [tone(-0.08), tone(-0.3), tone(0.14)]);
    chair(parts, MIDDLE + out, -1, ["#2f7a86", "#23636e", "#4796a0"]);
  }
}

/** Rolls out from the fire toward you. */
function rug({ stage, state }: Parts): void {
  const { tone } = stage;
  const { half, near, far } = RUG;
  const edge = lerp(far - 2, near, state.rug);
  /** One cloth on the other, each so much smaller all round. */
  const layer = (inset: number, fill: string) => {
    const from = Math.max(near + inset * 1.3, edge);
    const [wide, to] = [half - inset, far - inset * 1.3];
    if (from < to)
      stage.floor(MIDDLE - wide, MIDDLE + wide, FLOOR - 0.3, from, to, fill);
  };
  const [cloth, field] = [tone(-0.42), tone(-0.55)];
  layer(-1.6, "rgba(7,4,13,.28)");
  layer(0, cloth);
  layer(6, PAPER.gold);
  layer(8.4, field);
  layer(20, "#8f4e3d");
  layer(23, "#a8604a");
  if (state.rug < 0.99)
    stage.plane(edge, () =>
      sheet(
        stage,
        box(MIDDLE - half - 1, 214, half * 2 + 2, 8, 4),
        cloth,
        1.4,
        0.2,
      ),
    );
}

/** On a small table, below the pictures and beside the fire. */
/** It comes up where it stands: from the side it would go through the armchair. */
function lamp({ stage, state }: Parts, x: number, aside: number): void {
  const { ctx } = stage;
  const { light } = state;
  stage.plane(282, () => {
    ctx.globalAlpha *= clamp(state.lamp * 2.5);
    ctx.translate((1 - ease.out(aside)) * 110, (1 - ease.out(state.lamp)) * 12);
    sheet(stage, box(x - 6, 201, 1.8, 21), POLE, 0.6);
    sheet(stage, box(x + 4.2, 201, 1.8, 21), POLE, 0.6);
    sheet(stage, box(x - 9, 198.5, 18, 3.2, 1), "#5a3a45", 1, 0.2);
    ctx.translate(x, 0);
    sheet(
      stage,
      cut("M-2.6 198.5C-4.6 194 -2 192 -.8 189H.8C2 192 4.6 194 2.6 198.5Z"),
      "#8fb0b3",
      0.6,
      0.25,
    );
    sheet(
      stage,
      cut("M-5 177H5L8.5 189.5H-8.5Z"),
      mixHex("#8a6d3c", "#ffe0a0", light),
      1,
      0.2,
    );
    if (light > 0.01)
      stage.glow(
        0,
        185,
        56,
        fade("#ffd48a", 0.5 * light),
        fade("#ffb060", 0.12 * light),
        fade("#ffb060", 0),
      );
  });
}

/** Where a council's flag ends, and the top of its pole: clear of the mantel beside it and of the pictures over it. */
const FLAG = { end: 137.5, top: 169 };

/** The flag of the council this chapter is in. */
function councilFlag(
  { stage, state }: Parts,
  name: string,
  /** 1 where it stands, 0 out of the picture. */
  there: number,
): void {
  const { ctx } = stage;
  const since = stage.time - state.councilAt;
  const up = stage.reduced ? 1 : ease.out(clamp(since / 0.7));
  const open = stage.reduced ? 1 : ease.back(clamp((since - 0.35) / 0.6));
  const wave = Math.sin(stage.time * 1.3) * 0.5;
  const text = councilShortName(name);
  // Cut to its name, within reason.
  ctx.font = stage.font(900, 4.4);
  const long = clamp(ctx.measureText(text).width + 6, 17.5, 26);
  const x = FLAG.end - long;
  stage.plane(282, () => {
    ctx.translate((there - 1) * 90, (1 - up) * 20);
    ctx.globalAlpha *= clamp(since / 0.25);
    sheet(stage, box(x - 5, 219, 10, 3.4, 1), PAPER.gold, 0.8, 0.3);
    const { top } = FLAG;
    sheet(stage, box(x - 0.8, top + 1, 1.6, 219 - top), PAPER.pole, 0.8, 0.2);
    stage.dot(x, top, 2, PAPER.gold);
    if (open <= 0) return;
    const [a, b] = [long * 0.34, long * 0.63];
    ctx.translate(x + 0.8, top + 3);
    ctx.scale(open, 1);
    sheet(
      stage,
      cut(
        `M0 0C${a} ${-1.4 + wave} ${b} ${1.6 - wave} ${long} ${0.3 + wave}L${long - 2.5} ${7 + wave}L${long} ${13.8 + wave}C${b} ${15 - wave} ${a} ${12 + wave} 0 13.5Z`,
      ),
      "#c9a227",
      1.3,
      0.3,
    );
    ctx.fillStyle = PAPER.ink;
    ctx.textAlign = "center";
    const type = stage.fit(text, 900, 6.8, long - (long > 17.5 ? 6 : 4.5));
    ctx.fillText(text, (long - 2.1) / 2, 6.9 + type * 0.35);
  });
}

function chair(
  { stage }: Parts,
  x: number,
  facing: 1 | -1,
  [arm, back, seat]: readonly [string, string, string],
): void {
  const { ctx } = stage;
  const shape = shapes();
  const { z, size } = ARMCHAIR;
  stage.plane(z, () => {
    ctx.translate(x, FLOOR);
    ctx.scale(facing * size, size);
    sheet(stage, box(-19, -4, 4, 4), LEG, 0.4);
    sheet(stage, box(12, -4, 4, 4), LEG, 0.4);
    sheet(stage, shape.back, back, 1.6);
    sheet(stage, shape.seat, seat, 1.2);
    sheet(stage, shape.arm, arm, 1.4);
  });
}

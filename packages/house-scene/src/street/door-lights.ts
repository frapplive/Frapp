import { clamp, ease, lerp, TAU } from "../draw/maths";
import { box } from "../draw/paper";
import type { Parts } from "../scene-parts";
import { rattled } from "./rattle";

/** The three gaps between the columns; two lights hang in each. */
const BAYS = [
  [126, 159],
  [159, 201],
  [201, 234],
] as const;
const ALONG = [0.32, 0.68] as const;

/** Six lights over the door, one for each digit of the code. */
export function doorLights(parts: Parts): void {
  const { stage, state } = parts;
  if (state.bulbs < 0.01) return;
  const { ctx, time } = stage;
  const at = (bay: (typeof BAYS)[number], u: number): [number, number] => {
    const sag = 4 * u * (1 - u);
    return [
      lerp(bay[0], bay[1], u),
      151 +
        3.2 * sag +
        Math.sin(time * 1.1 + u * 5 + bay[0]) * 0.3 * sag +
        rattled(parts) * 1.4 * sag,
    ];
  };
  stage.plane(-23, () => {
    ctx.globalAlpha *= state.bulbs;
    ctx.strokeStyle = "#120c1e";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (const bay of BAYS)
      for (let i = 0; i <= 12; i++) {
        if (i) ctx.lineTo(...at(bay, i / 12));
        else ctx.moveTo(...at(bay, 0));
      }
    ctx.stroke();

    BAYS.flatMap((bay) => ALONG.map((u) => at(bay, u))).forEach(
      ([x, wire], i) => {
        const lit = i < state.digits;
        const since = time - (state.bulbLitAt[i] ?? 0);
        const swell = !lit
          ? 0
          : stage.reduced
            ? 1
            : ease.back(clamp(since / 0.3));
        const size = lit ? 0.8 + 0.2 * swell : 1;
        const y = wire + 4.2;
        ctx.fillStyle = lit ? "#120c1e" : "#d6c9dc";
        ctx.fill(box(x - 1.2, wire - 0.6, 2.4, 2.4, 0.4));
        if (lit && swell > 0)
          stage.glow(
            x,
            y,
            22 * swell,
            "rgba(255,214,130,.75)",
            "rgba(255,190,100,.20)",
            "rgba(255,190,100,0)",
          );
        ctx.fillStyle = lit ? "#fff0c4" : "#5b4c78";
        ctx.beginPath();
        ctx.ellipse(x, y, 3 * size, 3.8 * size, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = lit
          ? "rgba(255,255,255,.6)"
          : "rgba(239,228,246,.85)";
        ctx.lineWidth = lit ? 0.4 : 0.7;
        ctx.stroke();
      },
    );
  });
}

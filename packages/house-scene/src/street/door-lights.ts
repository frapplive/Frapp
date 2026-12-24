import { clamp, ease, lerp, TAU } from "../draw/maths";
import { box } from "../draw/paper";
import type { Parts } from "../scene-parts";
import { rattled } from "./rattle";

/** The three gaps between the columns, and how far along each its two lights hang, clear of the columns. */
const BAYS = [
  { from: 126, to: 159, along: [0.38, 0.72] },
  { from: 159, to: 201, along: [0.32, 0.68] },
  { from: 201, to: 234, along: [0.28, 0.62] },
] as const;
/** Where they hang across, how wide one is with its light, and how far out. */
export const LIGHTS = {
  at: BAYS.flatMap(({ from, to, along }) =>
    along.map((u) => lerp(from, to, u)),
  ),
  half: 3,
  z: -23,
};

/** Six lights over the door, one for each digit of the code. */
export function doorLights(parts: Parts): void {
  const { stage, state } = parts;
  if (state.bulbs < 0.01) return;
  const { ctx, time } = stage;
  const at = (bay: (typeof BAYS)[number], u: number): [number, number] => {
    const sag = 4 * u * (1 - u);
    return [
      lerp(bay.from, bay.to, u),
      151 +
        3.2 * sag +
        Math.sin(time * 1.1 + u * 5 + bay.from) * 0.3 * sag +
        rattled(parts) * 1.4 * sag,
    ];
  };
  stage.plane(LIGHTS.z, () => {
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

    BAYS.flatMap((bay) => bay.along.map((u) => at(bay, u))).forEach(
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
        ctx.fillStyle = "#120c1e";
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
        ctx.fillStyle = lit ? "#fff0c4" : "#2a2044";
        ctx.beginPath();
        ctx.ellipse(x, y, LIGHTS.half * size, 3.8 * size, 0, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = lit ? "rgba(255,255,255,.6)" : "rgba(239,228,246,.4)";
        ctx.lineWidth = 0.4;
        ctx.stroke();
      },
    );
  });
}

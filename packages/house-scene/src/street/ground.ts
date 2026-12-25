import { mixHex } from "@repo/color";
import { PAPER } from "../draw/colours";
import { clamp, lerp } from "../draw/maths";
import type { Parts } from "../scene-parts";

const LAWN = 232;
/** The path's width is set at the first slab and the last that is seen from across the street; it goes on past you at that rate. */
const SLABS = 17;
const EDGE = { from: -20, half: 30, wider: 40 / 420 };

/** The lawn, and the path up to the door, which takes the light as the door opens. */
export function ground({ stage, state }: Parts): void {
  const { ctx, eye, width, height } = stage;
  const horizon = eye.level;
  ctx.fillStyle = stage.linear(
    0,
    horizon,
    0,
    Math.max(height, horizon + 260),
    "#2c5c60",
    [0.16, "#1f454d"],
    [0.5, "#142a33"],
    [1, PAPER.ground],
  );
  ctx.fillRect(0, horizon, width, height - horizon + 2);

  /** A strip lying across the path, narrower the nearer the house it is. */
  const strip = (
    near: readonly [half: number, z: number],
    far: readonly [half: number, z: number],
    y: number,
    fill: string,
    shift = 0,
  ) =>
    stage.quad(
      [
        [180 - far[0] + shift, y, far[1]],
        [180 + far[0] + shift, y, far[1]],
        [180 + near[0] + shift, y, near[1]],
        [180 - near[0] + shift, y, near[1]],
      ],
      fill,
    );

  // Mown rows.
  for (let z = 60; z >= eye.z + 8; z -= 40)
    strip([680, z - 18], [680, z], LAWN, "rgba(255,255,255,.018)");
  // The path comes from behind you, however far back a small screen has you stand: it has no near end to see.
  const back = Math.min(eye.z, EDGE.from) - 10;
  strip(
    [EDGE.half + (EDGE.from - back) * EDGE.wider, back],
    [EDGE.half, EDGE.from],
    LAWN,
    "#4a3550",
  );

  for (let i = 0; ; i++) {
    const far = -26 - i * 25;
    const near = far - 20;
    if (far < eye.z + 5) break;
    const farHalf = lerp(27, 62, i / SLABS);
    const nearHalf = lerp(27.5, 65, i / SLABS);
    const shift = i % 2 ? 1.6 : -1.6;
    const lit = state.door * clamp(1 - i / 9) * 0.62 + 0.12 * clamp(1 - i / 6);
    strip(
      [nearHalf, near - 1.5],
      [farHalf, far - 1.5],
      LAWN,
      "rgba(8,4,14,.35)",
      shift + 1,
    );
    strip(
      [nearHalf, near],
      [farHalf, far],
      LAWN - 0.6,
      mixHex(i % 2 ? "#86708e" : "#7b6685", "#f1b96a", lit),
      shift,
    );
  }
}

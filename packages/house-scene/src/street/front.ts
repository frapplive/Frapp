import { mixHex } from "@repo/color";
import { PAPER, inkOn } from "../draw/colours";
import { crest } from "../draw/crest";
import { TAU, once, span } from "../draw/maths";
import { box, cut, lobes, sheet } from "../draw/paper";
import type { Point } from "../draw/stage";
import { room } from "../room/room";
import type { Parts } from "../scene-parts";
import { porchPosts } from "./garden";
import { flag } from "./flag";
import { doorLights } from "./door-lights";
import { rattled } from "./rattle";
import { isOn } from "./waking";

/** The windows, as places on the front: across, down, wide, high. */
const WINDOWS = [
  [82, 72, 12, 15],
  [266, 72, 12, 15],
  [51.5, 118, 17, 26],
  [85.5, 118, 17, 26],
  [139.5, 118, 13, 26],
  [171.5, 118, 17, 26],
  [207.5, 118, 13, 26],
  [257.5, 118, 17, 26],
  [291.5, 118, 17, 26],
  [51.5, 166, 17, 32],
  [85.5, 166, 17, 32],
  [139.5, 166, 13, 32],
  [257.5, 166, 17, 32],
  [291.5, 166, 17, 32],
  [207.5, 166, 13, 32],
] as const;
/** Where the first of them is across, and the last. */
const ALONG = [51.5, 291.5] as const;
/** Windows with people in them. */
const COMPANY = [5, 6, 12];
/** Dark ones: a house with everyone's lights on looks like a drawing of one. */
const DARK = { frapp: [4, 9], theirs: [4] };
export const COLUMNS = { at: [126.5, 157.5, 195.5, 226.5], width: 7.4, z: -18 };
const BUSHES = [48, 72, 98, 262, 288, 312];
const PORCH = 221.6;
/** The chapter's colour on its door, and on the seal in its gable with its letters: their middle, how big they may be, and how far they reach. */
export const DOOR = {
  shade: 0.1,
  z: 0,
  leaf: { x: 169, y: 166, width: 22, height: 56 },
} as const;
export const SEAL = {
  shade: 0.12,
  z: -18,
  disc: { x: 171.4, y: 75.4, width: 17.2, height: 17.2 },
  letters: {
    x: 180,
    y: 84.5,
    size: (letters: string) => (letters.length > 2 ? 6.4 : 8),
    room: 14.4,
  },
} as const;
/** How close you come to the columns before they thin out: they are past the edges of a computer's screen by then. */
const BESIDE = 3;

const shapes = once(() => ({
  roof: cut("M24 101L58 50H302L336 101Z"),
  gable: cut("M118 99L180 56L242 99Z"),
  door: cut("M169 222V178a11 11 0 0 1 22 0V222Z"),
  doorframe: cut("M165 222V178a15 15 0 0 1 30 0V222Z"),
  /** Everything but the way in. */
  round: cut("M-900 -900H1300V900H-900ZM169 222V178a11 11 0 0 1 22 0V222Z"),
  /** Close under the beam, on the dark wall: a lit window behind it would swallow it. */
  lamp: cut("M176.6 109.2H183.4L182.2 114.6H177.8Z"),
  lampTop: cut("M178.6 107.4H181.4L184.4 109.6H175.6Z"),
  bushes: (
    [
      [15, 13],
      [18, 16],
      [14, 12],
      [14, 12],
      [19, 17],
      [15, 13],
    ] as const
  ).map(([width, height], i) =>
    lobes(width, height, 8, 20 + i, { flat: true }),
  ),
}));

/** The way in. */
export const doorway = (): Path2D => shapes().door;

/** The front of the house, from the flag on its roof to the bushes by its steps. */
export function house(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx, tone } = stage;
  const { roof, gable, door, lamp, lampTop, bushes } = shapes();

  flag(parts);
  stage.plane(26, () => {
    for (const x of [66, 280]) {
      sheet(stage, box(x, 34, 14, 44), "#4b3d72", 1);
      sheet(stage, box(x - 2, 31, 18, 5, 1), PAPER.trimDark, 1);
    }
  });
  stage.plane(10, () => {
    sheet(stage, roof, PAPER.roof, 2);
    ctx.strokeStyle = "rgba(195,180,208,.10)";
    ctx.lineWidth = 0.8;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(58 - i * 5.6, 50 + i * 8.4);
      ctx.lineTo(302 + i * 5.6, 50 + i * 8.4);
      ctx.stroke();
    }
    sheet(stage, box(56, 47.5, 248, 3.4, 1), PAPER.trimDark, 0.8);
  });
  stage.plane(0, () => wall(parts));

  stage.through(0, door, () => {
    if (state.door > 0.01) room(parts);
    else {
      ctx.fillStyle = "#2a1c2c";
      ctx.fillRect(0, 0, stage.width, stage.height);
    }
  });
  stage.through(0, door, () => leaf(parts));
  porch(parts);

  stage.plane(-1, () =>
    sheet(stage, box(162.5, 220.2, 35, 2.6, 0.6), PAPER.trimLight, 0.8, 0.2),
  );
  stage.plane(
    COLUMNS.z,
    () => {
      for (const x of COLUMNS.at) {
        sheet(
          stage,
          box(x, 108, COLUMNS.width, 112),
          stage.linear(
            x,
            0,
            x + COLUMNS.width,
            0,
            "#d9ccdf",
            PAPER.trim,
            PAPER.trimDark,
          ),
          1.8,
          0.2,
        );
        for (const y of [105, 217.6])
          sheet(
            stage,
            box(x - 2, y, 11.4, 4.6, 0.8),
            PAPER.trimLight,
            0.8,
            0.2,
          );
      }
      sheet(stage, box(119, 98.4, 122, 7.6, 1), PAPER.trimLight, 1.6, 0.2);
      sheet(stage, gable, PAPER.wall, 2.2, 0);
      ctx.strokeStyle = PAPER.trimLight;
      ctx.lineWidth = 3.6;
      ctx.lineJoin = "round";
      ctx.stroke(gable);
      if (state.letters) {
        const seal = tone(SEAL.shade);
        const { x, y, width, height } = SEAL.disc;
        sheet(stage, box(x, y, width, height, width / 2), seal, 0.8, 0.3);
        ctx.fillStyle = inkOn(seal);
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const { letters } = SEAL;
        stage.fit(
          state.letters,
          700,
          letters.size(state.letters),
          letters.room,
        );
        ctx.fillText(state.letters, letters.x, letters.y);
        ctx.textBaseline = "alphabetic";
      } else {
        stage.dot(180, 84, 8.6, PAPER.gold);
        ctx.save();
        ctx.translate(180 - 6.2, 84 - 6.4);
        crest(stage, 12.6);
        ctx.restore();
      }
      // The porch light, left on. It swings when the door is rattled.
      ctx.save();
      ctx.translate(180, 105.6);
      ctx.rotate(rattled(parts) * 0.2);
      ctx.translate(-180, -105.6);
      ctx.fillStyle = PAPER.iron;
      ctx.fillRect(179.5, 105.6, 1, 2.4);
      ctx.fill(lampTop);
      ctx.fillStyle = PAPER.warm;
      ctx.fill(lamp);
      ctx.restore();
    },
    BESIDE,
  );

  doorLights(parts);
  porchPosts(parts);
  stage.plane(-22, () =>
    sheet(stage, box(117, PORCH, 126, 6, 1), "#a999bb", 1.2, 0.2),
  );
  stage.plane(-27, () =>
    sheet(stage, box(148, 226.4, 64, 5.6, 1), "#b9aac8", 1.4, 0.2),
  );
  stage.plane(-24, () =>
    bushes.forEach((bush, i) => {
      ctx.save();
      ctx.translate(BUSHES[i] as number, 232);
      sheet(stage, bush, i % 2 ? "#2c6a6b" : "#255a5e", 1.2, 0);
      ctx.restore();
    }),
  );
  if (isOn(parts, "porch"))
    stage.plane(-19, () =>
      stage.glow(
        180,
        150,
        86,
        "rgba(255,190,100,.34)",
        "rgba(255,170,80,.10)",
        "rgba(255,170,80,0)",
      ),
    );
}

/** The front wall, with its windows and the frame round the door. */
function wall(parts: Parts): void {
  const { stage } = parts;
  const { ctx } = stage;
  sheet(
    stage,
    box(38, 102, 284, 130),
    stage.linear(0, 102, 0, 232, PAPER.wall, PAPER.wallLow),
    2,
  );
  ctx.fillStyle = "rgba(8,4,16,.20)";
  ctx.fillRect(118, 104, 124, 124);
  sheet(stage, box(38, 152.6, 284, 2.6), "#54467c", 0.6);
  for (const x of [88, 272]) {
    sheet(
      stage,
      cut(`M${x - 12} 97V70L${x} 58L${x + 12} 70V97Z`),
      PAPER.wall,
      1.4,
    );
    sheet(
      stage,
      cut(
        `M${x - 15.5} 72L${x} 56L${x + 15.5} 72L${x + 13} 74L${x} 61L${x - 13} 74Z`,
      ),
      PAPER.trim,
      1,
    );
  }
  WINDOWS.forEach((_, i) => pane(parts, i));
  sheet(stage, box(31, 97.4, 298, 6, 1), PAPER.trim, 1.6, 0.2);
  sheet(stage, shapes().doorframe, PAPER.trim, 1.2, 0.2);
}

/** How close you come to the front wall before it is behind you. By then the way in is wider than any screen. */
const PASSED = 1;

/** All that is left of the house on its doorstep: the wall you walk through, solid until it is out of sight, and the open door you pass. */
export function front(parts: Parts): void {
  const { stage } = parts;
  const { ctx, eye } = stage;
  stage.plane(
    0,
    () => {
      ctx.clip(shapes().round, "evenodd");
      wall(parts);
    },
    PASSED,
  );
  if (-eye.z > PASSED) stage.through(0, shapes().door, () => leaf(parts));
  else leaf(parts);
}

/** A window: its frame, the light in it, the curtains, and sometimes someone. */
function pane(parts: Parts, i: number): void {
  const { stage, state } = parts;
  const { ctx } = stage;
  const [x, y, width, height] = WINDOWS[i] as (typeof WINDOWS)[number];
  const { dark = state.letters ? DARK.theirs : DARK.frapp, company = COMPANY } =
    state.setting.windows ?? {};
  const lit = !dark.includes(i) && isOn(parts, "windows", span(x, ...ALONG));

  sheet(
    stage,
    box(x - 2, y - 2, width + 4, height + 4, 1),
    PAPER.trim,
    0.7,
    0.2,
  );
  ctx.fillStyle = lit
    ? stage.linear(0, y, 0, y + height, PAPER.warm, PAPER.warmLow)
    : "#1b1530";
  ctx.fillRect(x, y, width, height);
  if (lit) {
    ctx.fillStyle = "rgba(143,78,61,.34)";
    ctx.beginPath();
    for (const [edge, way] of [
      [x, 1],
      [x + width, -1],
    ] as const) {
      ctx.moveTo(edge, y);
      ctx.quadraticCurveTo(
        edge + way * width * 0.42,
        y + height * 0.1,
        edge + way * width * 0.1,
        y + height * 0.8,
      );
      ctx.lineTo(edge, y + height * 0.8);
      ctx.closePath();
    }
    ctx.fill();
    if (company.includes(i)) {
      const drift = Math.sin(stage.time * 0.5 + i) * 0.35;
      ctx.save();
      ctx.clip(box(x, y, width, height));
      ctx.fillStyle = "#6a3a3c";
      if (width > 14) {
        const near = i === 12;
        someone(
          ctx,
          x + width * 0.255 + drift,
          y + height,
          near ? 11.4 : 9.4,
          0.98,
          near,
        );
        someone(ctx, x + width * 0.745 - drift, y + height, 8.6, 0.92, !near);
      } else someone(ctx, x + width * 0.27 + drift, y + height, 9, 0.8, true);
      ctx.restore();
    }
  }
  ctx.strokeStyle = lit ? "#8a5a3c" : "#2f2747";
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(x + width / 2, y);
  ctx.lineTo(x + width / 2, y + height);
  ctx.moveTo(x, y + height * 0.46);
  ctx.lineTo(x + width, y + height * 0.46);
  ctx.stroke();
  sheet(
    stage,
    box(x - 3.4, y + height + 1.6, width + 6.8, 2.4, 0.6),
    PAPER.trim,
    0.6,
    0.2,
  );
}

/** A head and shoulders against the light, `tall` up from the sill. */
function someone(
  ctx: CanvasRenderingContext2D,
  x: number,
  sill: number,
  tall: number,
  size: number,
  longHair: boolean,
): void {
  const y = sill - tall;
  const k = size;
  ctx.beginPath();
  ctx.ellipse(x, y, 1.55 * k, 1.95 * k, 0, 0, TAU);
  ctx.fill();
  ctx.fill(
    cut(
      `M${x - 0.8 * k} ${y + 1.2 * k}H${x + 0.8 * k}V${y + 2.9 * k}C${x + 2.4 * k} ${y + 3.3 * k} ${x + 3.3 * k} ${y + 4 * k} ${x + 3.5 * k} ${y + 6 * k}V${sill + 1}H${x - 3.5 * k}V${y + 6 * k}C${x - 3.3 * k} ${y + 4 * k} ${x - 2.4 * k} ${y + 3.3 * k} ${x - 0.8 * k} ${y + 2.9 * k}Z`,
    ),
  );
  if (longHair)
    ctx.fill(
      cut(
        `M${x - 1.9 * k} ${y + 2.6 * k}C${x - 2.6 * k} ${y - 2.9 * k} ${x + 2.6 * k} ${y - 2.9 * k} ${x + 1.9 * k} ${y + 2.6 * k}Z`,
      ),
    );
}

/**
 * The door itself: shut it fills its arch, open it swings into the hall, and
 * on back against the wall as you come through, so it is out of your way
 * before you are past it. Rattled, it gives on its lock.
 */
function leaf(parts: Parts): void {
  const { stage, state } = parts;
  const { tone } = stage;
  const through = Math.max(
    span(state.walk, 0.5, 0.72),
    span(state.dash, 0.6, 1),
  );
  const swing = state.door * 1.42 + through * 1.3;
  const [across, away] = [Math.cos(swing), Math.sin(swing)];
  const gives = Math.abs(rattled(parts)) * 3.4;
  const at = (u: number, y: number): Point => [
    169 + (22 * across - gives) * u,
    y,
    22 * u * away,
  ];
  const panel = (
    u0: number,
    u1: number,
    y0: number,
    y1: number,
    fill: string,
  ) => stage.quad([at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)], fill);

  panel(
    0,
    1,
    166,
    222,
    mixHex(
      state.letters ? tone(DOOR.shade) : PAPER.gold,
      state.letters ? tone(-0.4) : PAPER.goldDark,
      state.door * 0.55,
    ),
  );
  const light = mixHex(PAPER.warm, PAPER.warmLow, 0.3 + state.door * 0.4);
  panel(0.12, 0.46, 169, 178, light);
  panel(0.54, 0.88, 169, 178, light);
  for (const [u0, u1] of [
    [0.17, 0.45],
    [0.55, 0.83],
  ] as const)
    for (const [y0, y1] of [
      [183, 198],
      [203, 217],
    ] as const)
      panel(u0, u1, y0, y1, "rgba(41,33,9,.24)");
  const knob = at(0.88, 201);
  // Behind you, once you are past the door.
  if (knob[2] <= stage.eye.z + 1) return;
  const [x, y, scale] = stage.project(knob);
  stage.dot(x, y, 1.1 * scale, "#fff6da");
}

/** The porch is a floor you walk over, back to the wall and the doorstep. */
function porch({ stage, state }: Parts): void {
  stage.floor(117, 243, PORCH, -22, 0.5, "#8f80a4");
  stage.floor(117, 243, PORCH - 0.1, -7, 0.5, "rgba(20,10,34,.26)");
  stage.floor(
    163,
    197,
    PORCH - 0.2,
    -22,
    0.5,
    mixHex("#a08fb2", "#f1c27a", state.door * 0.6),
  );
  stage.floor(148, 212, 226.4, -27, -22, "#9d8db1");
}

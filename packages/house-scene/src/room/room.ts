import { mixHex } from "@repo/color";
import { PAPER, fade } from "../draw/colours";
import { clamp, span } from "../draw/maths";
import { box, sheet } from "../draw/paper";
import type { Parts } from "../scene-parts";
import { council } from "./council";
import { furniture } from "./furniture";
import { hearth } from "./hearth";
import { ROOM } from "./place";
import { onTheWall } from "./wall";

/** A chapter's room is violet, a council's is teal. */
const PAINT = {
  chapter: {
    wall: "#41346a",
    wainscot: "#33284f",
    left: "#3a2e5e",
    right: "#2f2550",
    ceiling: "#282040",
    floor: "#6b4440",
    rail: "#5b4c83",
    crown: "#6a5b92",
    panel: "#3b2f5c",
    panels: [90, 118, 222, 250],
  },
  council: {
    wall: "#1f4a55",
    wainscot: "#17383f",
    left: "#1c434d",
    right: "#153640",
    ceiling: "#11272f",
    floor: "#5a4038",
    rail: "#35707c",
    crown: "#478692",
    panel: "#1c444e",
    panels: [90, 118, 146, 194, 222, 250],
  },
} as const;

/** Pictures along the right wall, seen edge on: where each is, going back. The last is as far back as a phone sees all of it. */
const GALLERY = [
  [74, 106],
  [120, 152],
  [166, 198],
  [212, 244],
  [260, 292],
] as const;
/** How much of one has to be on the screen, in points: thinner than this it is a gold line and no picture. */
const THIN = [13, 14] as const;
const GALLERY_ROWS = [
  [74, 112],
  [122, 160],
] as const;
const GALLERY_FACES = ["#c9a68a", "#5f8a93", "#b98a5a", "#8a6a9a"] as const;

export function room(parts: Parts): void {
  const { stage, state } = parts;
  shell(parts);
  if (state.room === "council") {
    council(parts);
    return;
  }
  hearth(parts);
  stage.plane(ROOM.back - 4, () => onTheWall(parts));
  furniture(parts);
}

function shell(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx } = stage;
  const { left, right, top, floor, back, near } = ROOM;
  const isCouncil = state.room === "council";
  const paint = PAINT[state.room];
  const { light } = state;

  ctx.fillStyle = paint.right;
  ctx.fillRect(0, 0, stage.width, stage.height);
  stage.floor(left, right, top, near, back, paint.ceiling);
  for (let i = 1; i < 5; i++)
    stage.floor(
      left,
      right,
      top + 0.1,
      i * 60,
      i * 60 + 12,
      "rgba(255,240,220,.045)",
    );
  stage.floor(left, right, floor, near, back, paint.floor);
  for (let x = left + 16; x < right; x += 32)
    stage.floor(x, x + 16, floor, near, back, "rgba(40,16,26,.22)");
  stage.side(left, top, floor, near, back, paint.left);
  stage.side(right, top, floor, near, back, paint.right);

  for (const [x, inward] of [
    [left, 1],
    [right, -1],
  ] as const) {
    stage.side(x, 176, floor, near, back, paint.wainscot);
    stage.side(x + inward * 1.5, 173, 177, near, back, paint.rail);
    stage.side(x + inward * 2, top, top + 6, near, back, paint.crown);
  }
  // Tall windows on the evening: both sides in a council's room, where nobody's pictures hang.
  for (const [z0, z1] of [
    [90, 140],
    [190, 240],
  ] as const)
    for (const [x, inward] of isCouncil
      ? ([
          [left, 1],
          [right, -1],
        ] as const)
      : ([[left, 1]] as const)) {
      const middle = (z0 + z1) / 2;
      const { trim } = PAPER;
      stage.side(x + inward, 76, 168, z0 - 5, z1 + 5, trim);
      stage.side(x + inward * 1.4, 80, 164, z0, z1, "#8d5560");
      stage.side(x + inward * 1.4, 80, 118, z0, z1, "#5b3a66");
      stage.side(x + inward * 1.8, 80, 164, middle - 1.4, middle + 1.4, trim);
      stage.side(x + inward * 1.8, 118, 121, z0, z1, trim);
    }

  if (!isCouncil && state.frames > 0.02) gallery(parts);

  stage.plane(back, () => {
    const width = right - left;
    ctx.fillStyle = paint.wall;
    ctx.fillRect(left, top, width, floor - top);
    ctx.fillStyle = "rgba(255,240,220,.028)";
    for (let x = left; x < right; x += 12) ctx.fillRect(x, top, 6, 150);
    ctx.fillStyle = paint.wainscot;
    ctx.fillRect(left, 176, width, 46);
    sheet(stage, box(left, 173, width, 4), paint.rail, 1, 0.15);
    for (const x of paint.panels)
      sheet(stage, box(x, 182, 20, 32, 1), paint.panel, 0.5, 0.1);
    sheet(stage, box(left, top, width, 6), paint.crown, 1.6, 0.15);
    sheet(stage, box(left, 217, width, 5), paint.rail, 0.6, 0.15);

    ctx.globalCompositeOperation = "screen";
    /** Light on this wall, and no further than its edges. */
    const wash = (y: number, radius: number, ...stops: string[]) => {
      ctx.fillStyle = stage.radial(180, y, radius, ...stops);
      ctx.fillRect(left, top, width, floor - top);
    };
    if (!isCouncil) {
      const flicker = 0.3 + 0.05 * Math.sin(stage.time * 7) + light * 0.12;
      wash(
        200,
        120,
        fade("#ff9a4a", flicker),
        fade("#ff8a40", 0.07),
        fade("#ff8a40", 0),
      );
    }
    if (light)
      wash(
        96,
        160,
        fade("#ffd48a", (isCouncil ? 0.24 : 0.34) * light),
        fade("#ffb060", 0.12 * light),
        fade("#ffb060", 0),
      );
    ctx.globalCompositeOperation = "source-over";
  });
}

/** The pictures on the right wall, those that can be seen for what they are. */
function gallery({ stage, state }: Parts): void {
  const { ctx } = stage;
  const { right } = ROOM;
  const wood = mixHex("#a4875a", PAPER.gold, state.light * 0.7);
  const hung = stage.reduced ? 1 : clamp((stage.time - state.framesAt) / 0.3);
  /** Where on the screen something on that wall is, no further than its edge. */
  const across = (z: number) =>
    z > stage.eye.z + 4
      ? Math.min(stage.width, stage.project([right, 0, z])[0])
      : stage.width;
  GALLERY.forEach(([z0, z1], i) => {
    const seen = span(across(z0) - across(z1), ...THIN);
    if (!seen) return;
    ctx.save();
    ctx.globalAlpha *= seen * hung * state.frames;
    GALLERY_ROWS.forEach(([y0, y1], row) => {
      stage.side(right - 1.5, y0, y1, z0, z1, wood);
      stage.side(
        right - 1.8,
        y0 + 4,
        y1 - 4,
        z0 + 4,
        z1 - 4,
        state.people.length || state.taken.people
          ? (GALLERY_FACES[(i + row) % GALLERY_FACES.length] as string)
          : PAPER.frameDark,
      );
    });
    ctx.restore();
  });
}

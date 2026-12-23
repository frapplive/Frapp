import { mixHex } from "@repo/color";
import { PAPER, fade, inkOn } from "../draw/colours";
import { clamp, closing, ease, lerp, once, span } from "../draw/maths";
import { box, cut, sheet } from "../draw/paper";
import {
  CLOSES_UP,
  type Letter,
  type Space,
  breakLines,
  place,
  wordsOf,
  written,
} from "../letters";
import type { Parts } from "../scene-parts";
import { LETS_GO, type OnTheWall } from "../state";
import { fadeBlank } from "./bunting";
import { ROOM, SEAT } from "./place";
import { hang } from "./taken";

const SIDES = [-1, 1] as const;
/** The table: its top, its edges, its near end and its far one. */
const TABLE = { y: SEAT.y, left: 138, right: 222, near: 128, far: 270 };
/** Chairs down each side, the furthest first. The nearest is as near as a phone sees all of it. */
const CHAIRS = [256, 229.5, 203] as const;
/** A space between words, and one line to the next, in letters. */
const GAP = 0.3;
const LEADING = 1.16;

const shapes = once(() => ({
  hem: cut("M112 48.5H248V93L216 92.5L180 100L144 92.5L112 93Z"),
  card: cut("M-6.5 0L-5.5 -6H5.5L6.5 0Z"),
  sconce: cut("M-5 66H5L3 78H-3Z"),
}));

/** A council's room: its banner, a long table, and a flag for each chapter. */
export function council(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx } = stage;
  stage.plane(ROOM.back - 5, () => {
    banner(parts);
    clock(parts);
    flags(parts);
    sconces(parts);
  });
  // On a short screen the form needs the room, so the table waits.
  if (state.cleared > 0.98) return;
  ctx.save();
  ctx.globalAlpha *= 1 - state.cleared;
  if (state.chairs > 0.01) chairs(parts);
  table(parts);
  hang(parts, "seat", state.seat, (card) => seat(parts, card));
  ctx.restore();
}

function banner(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx, time, tone } = stage;
  /** How wide a letter is at a size of 1. Set in real type, unlike the bunting. */
  const wide = (letter: Letter) => {
    ctx.font = stage.font(900, 100);
    return ctx.measureText(letter.character.toUpperCase()).width / 100;
  };
  const widths = new Map(state.name.map((letter) => [letter, wide(letter)]));
  const widthOf = (line: Letter[][]) =>
    line.flat().reduce((sum, letter) => sum + (widths.get(letter) ?? 0), 0) +
    (line.length - 1) * GAP;
  const { lines, size } = breakLines(wordsOf(state.name), (tried) =>
    Math.min(
      120 / Math.max(...tried.map(widthOf)),
      40 / (tried.length * LEADING),
      26,
    ),
  );

  const blank = fadeBlank(parts, !lines.length);
  const empty = blank > 0.5;
  const sway = Math.sin(time * 0.8) * 0.8;
  const cloth = cut(
    `M108 44H252L${250 + sway} 104L${216 + sway} 98L180 106L${144 + sway} 98L${110 + sway} 104Z`,
  );
  const colour = mixHex("#143a44", tone(-0.18), 1 - blank);
  ctx.fillStyle = "#d9ccdf";
  ctx.fill(box(102, 41.5, 156, 3.4, 1.7));
  for (const x of [101, 259]) stage.dot(x, 43.2, 2.7, PAPER.gold);
  sheet(stage, cloth, colour, 2.2, 0.3);
  ctx.save();
  ctx.clip(cloth);
  ctx.strokeStyle = empty ? "rgba(239,224,196,.35)" : PAPER.gold;
  ctx.lineWidth = 1.3;
  if (empty) ctx.setLineDash([3, 2.6]);
  ctx.stroke(shapes().hem);
  ctx.restore();

  // For the cloth's own colour, though the first letter is printed while it is still being dyed.
  ctx.fillStyle = inkOn(tone(0));
  ctx.textAlign = "center";
  const leading = size * LEADING;
  const top = 70 - (lines.length * leading) / 2;
  lines.forEach((line, row) => {
    let x = 180 - (widthOf(line) * size) / 2;
    for (const word of line) {
      for (const letter of word) {
        const width = (widths.get(letter) ?? 0) * size;
        // Print doesn't slide across print: on another line it is printed again.
        if (letter.row !== row) {
          if (letter.at) letter.born = Math.max(letter.born, time);
          letter.at = null;
          letter.row = row;
        }
        const at = place(
          letter,
          x + width / 2,
          top + row * leading + size * 0.86,
          size,
          stage.elapsed,
        );
        if (time >= letter.born) {
          const grown = stage.arrive(letter.born, 0.3);
          ctx.save();
          ctx.translate(at.x, at.y);
          ctx.scale(grown, grown);
          ctx.font = stage.font(900, at.size);
          ctx.fillText(letter.character.toUpperCase(), 0, 0);
          ctx.restore();
        }
        x += width;
      }
      x += size * GAP;
    }
  });
  // Printed on, not hung: what is deleted fades where it is.
  state.falling = state.falling.filter(({ at, fell, character }) => {
    const gone = (time - fell) / LETS_GO;
    if (!at || gone >= 1 || stage.reduced) return false;
    ctx.save();
    ctx.globalAlpha *= 1 - gone;
    ctx.font = stage.font(900, at.size);
    ctx.fillText(character.toUpperCase(), at.x, at.y);
    ctx.restore();
    return true;
  });
}

/** Over the table's far end. */
function clock({ stage, state }: Parts): void {
  const { ctx } = stage;
  if (state.cleared > 0.98) return;
  ctx.save();
  ctx.globalAlpha *= 1 - state.cleared;
  sheet(stage, box(171, 112, 18, 18, 9), PAPER.gold, 1.2, 0.3);
  stage.dot(180, 121, 7, PAPER.card);
  ctx.strokeStyle = PAPER.ink;
  ctx.lineWidth = 0.9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(182.8, 122.6);
  ctx.lineTo(180, 121);
  ctx.lineTo(180.4, 115.8);
  ctx.stroke();
  ctx.restore();
}

/** One for each chapter to come. They wait, furled, until the council is approved. */
function flags({ stage, state }: Parts): void {
  const { ctx } = stage;
  if (state.cleared > 0.98 || state.flags <= 0) return;
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1;
    const x = 180 + side * (36 + (i >> 1) * 27);
    const up = ease.out(clamp(state.flags * 4 - i));
    const at = (across: number) => x + side * across;
    ctx.save();
    ctx.translate(0, (1 - up) * 14);
    ctx.globalAlpha *= up * (1 - state.cleared);
    sheet(stage, box(x - 0.8, 110, 1.6, 49), PAPER.pole, 0.8, 0.2);
    stage.dot(x, 109, 2, PAPER.gold);
    const tip = 14.5 + Math.sin(stage.time + i) * 0.5;
    sheet(
      stage,
      cut(
        `M${x} 112C${at(8)} 114 ${at(13)} 121 ${at(tip)} 129L${at(11)} 153C${at(7.5)} 148 ${at(3.5)} 155 ${x} 151Z`,
      ),
      "#cfc1a4",
      1.3,
      0.3,
    );
    ctx.strokeStyle = "rgba(10,4,20,.28)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(at(4), 114.5);
    ctx.quadraticCurveTo(at(6.6), 133, at(4.4), 151);
    ctx.moveTo(at(8), 117.5);
    ctx.quadraticCurveTo(at(10.8), 134, at(8.4), 150);
    ctx.stroke();
    sheet(stage, box(x - 2.6, 154.5, 5.2, 6, 1), PAPER.gold, 0.6, 0.3);
    ctx.restore();
  }
}

/** A light each side of the banner. */
function sconces({ stage, state }: Parts): void {
  const { ctx } = stage;
  const { light } = state;
  for (const x of [93, 267]) {
    ctx.save();
    ctx.translate(x, 0);
    sheet(stage, shapes().sconce, mixHex("#8a6d3c", "#ffe0a0", light), 1, 0.3);
    ctx.fillStyle = "#231932";
    ctx.fill(box(-1, 78, 2, 6));
    if (light > 0.01)
      stage.glow(
        0,
        68,
        46,
        fade("#ffd48a", 0.55 * light),
        fade("#ffb060", 0.13 * light),
        fade("#ffb060", 0),
      );
    ctx.restore();
  }
}

function chairs({ stage, state }: Parts): void {
  const { ctx, tone } = stage;
  const out = (1 - ease.out(state.chairs)) * 80;
  for (const middle of CHAIRS)
    for (const side of SIDES) {
      const at = (across: number) => 180 + side * (across + out);
      const [near, far] = [middle - 9, middle + 9];
      const leg = (across: number, z: number) =>
        stage.plane(z, () => {
          ctx.fillStyle = "#1d1228";
          ctx.fill(box(at(across) - 1.1, 199, 2.2, 23.5));
        });
      const back = (across: number, inset: number, fill: string) => {
        const x = at(across);
        const [y0, y1, y2] = [160 + inset, 164 + inset, 199 - inset];
        const [z0, z1] = [near + inset, far - inset];
        stage.quad(
          [
            [x, y1, z0],
            [x, y0, near + 4 + inset],
            [x, y0, far - 4 - inset],
            [x, y1, z1],
            [x, y2, z1],
            [x, y2, z0],
          ],
          fill,
        );
      };
      const [inner, outer] = [at(46), at(70)];
      stage.floor(inner, outer, 221.8, near + 2, far + 2, "rgba(7,4,13,.26)");
      leg(67, far);
      leg(48, far);
      back(69, 0, tone(-0.42));
      back(67.4, 0, tone(-0.24));
      back(67.2, 3, tone(-0.08));
      stage.floor(at(46), at(68), 198, near, far, tone(-0.02));
      stage.plane(near, () => {
        const left = Math.min(at(46), at(69));
        sheet(stage, box(left, 198, 23, 4.4, 1), tone(-0.34), 0.8, 0.2);
      });
      leg(67, near);
      leg(48, near);
    }
}

function table({ stage, state }: Parts): void {
  const { ctx, tone } = stage;
  const { y, left, right, near, far } = TABLE;
  stage.floor(left + 6, right - 6, 222, near + 8, far, "rgba(7,4,13,.35)");
  stage.floor(left, right, y, near, far, "#7a4f3a");
  stage.floor(left + 7, right - 7, y - 0.1, near + 8, far - 6, "#8a5b43");
  stage.floor(176, 184, y - 0.2, near, far, tone(-0.3));
  stage.plane(near, () => {
    sheet(stage, box(left, y, right - left, 6, 0.6), "#5f3b2c", 1.6, 0.2);
    sheet(stage, box(left + 5, y + 6, 6, 32), "#3d2620", 1);
    sheet(stage, box(right - 11, y + 6, 6, 32), "#3d2620", 1);
  });
  const set = span(state.chairs, 0.6, 0.85);
  if (set)
    for (const z of [260, 230])
      for (const side of SIDES)
        stage.plane(z, () => {
          ctx.globalAlpha *= set;
          ctx.translate(180 + side * 27, y);
          sheet(stage, shapes().card, PAPER.card, 0.8, 0.3);
          ctx.fillStyle = "#b9a985";
          ctx.fillRect(-5.7, -6, 11.4, 1.6);
        });
}

/** One line on your card: its baseline is `y` up from the table. */
type Line = { text: string; weight: number; size: number; y: number };

/** What each thing on your card may take up, from one edge to the other. */
const ON_CARD = {
  name: { room: 40, largest: 5.6, smallest: 4.3, two: true },
  title: { room: 40, largest: 3.9, smallest: 3.3, two: true },
  /** The title until there is a name. */
  alone: { room: 40, largest: 6.4, smallest: 4.4, two: true },
} satisfies Record<string, Space>;

/**
 * What your card says, from its foot up: your title under your name, or on its
 * own until there is one. A long one takes a second line and a taller card,
 * but not both: that would hide the places down the table.
 */
export function cardOf(
  { title, name }: OnTheWall["seat"],
  /** How wide something is, set at a size of 1. */
  wide: (text: string, weight: number) => number,
): { lines: Line[]; tall: number } {
  const write = (text: string, weight: number, space: Space) => ({
    ...written(text, (row) => wide(row, weight), space),
    weight,
  });
  const named = write(name, 700, ON_CARD.name);
  const two = named.lines.length === 1;
  const parts = name
    ? [write(title, 500, { ...ON_CARD.title, two }), named]
    : [write(title, 700, ON_CARD.alone)];

  const lines: Line[] = [];
  let y = name ? 1.9 : parts[0]!.lines.length > 1 ? 2.6 : 3.6;
  for (const { lines: rows, size, weight } of parts) {
    for (const text of [...rows].reverse()) {
      lines.push({ text, weight, size, y });
      y += size * 1.12;
    }
    // Up to where the letters over it stand.
    y += 1.5 - size * 0.4;
  }
  const top = lines[lines.length - 1] as Line;
  return { lines, tall: Math.max(14, top.y + top.size * 0.72 + 3.7) };
}

/** Your own place, at the head of the table. */
function seat({ stage, state }: Parts, card: OnTheWall["seat"]): void {
  const { ctx, tone } = stage;
  const { lines, tall } = cardOf(card, (text, weight) => {
    ctx.font = stage.font(weight, 100);
    return ctx.measureText(text).width / 100;
  });
  state.card = lerp(state.card, tall, closing(stage.elapsed, CLOSES_UP));
  const high = state.card;
  /** It leans back, so it is narrower at its top. */
  const top = 25 - high * 0.18;
  stage.plane(SEAT.z, () => {
    const size = stage.arrive(state.seatAt);
    ctx.translate(180, SEAT.y);
    ctx.scale(size, size);
    const paper = cut(`M-25 0L${-top} ${-high}H${top}L25 0Z`);
    sheet(stage, paper, PAPER.card, 1.3, 0.4);
    ctx.fillStyle = tone(0);
    ctx.fillRect(-top, -high, top * 2, 2.2);
    ctx.fillStyle = PAPER.ink;
    ctx.textAlign = "center";
    for (const { text, weight, size: type, y } of lines) {
      ctx.font = stage.font(weight, type);
      ctx.fillText(text, 0, -y);
    }
  });
}

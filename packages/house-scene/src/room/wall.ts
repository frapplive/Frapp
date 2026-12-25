import { mixHex } from "@repo/color";
import { PAPER, inkOn } from "../draw/colours";
import { ease, once } from "../draw/maths";
import { box, cut, sheet } from "../draw/paper";
import type { Stage } from "../draw/stage";
import { characters, twoLines } from "../letters";
import type { Parts } from "../scene-parts";
import type { HungPerson, HungYou } from "../state";
import { bunting } from "./bunting";
import { hang } from "./taken";

/** Three frames each side of the fire, on two rows, filled from the outside in. */
export const FRAMES = [0, 1].flatMap((row) =>
  [0, 1, 2].flatMap((i) => [
    { x: 86.5 + i * 17.7, y: 119.5 + row * 24 },
    { x: 257.7 - i * 17.7, y: 119.5 + row * 24 },
  ]),
);
const FRAME = { width: 15.8, height: 20.4, edge: 1.9 };
const YOURS = { x: 163.5, y: 106, width: 33, height: 41, edge: 2.6 };
const WOODS = ["#c9a24a", "#efe0c4", "#8a5a3c", "#d6c9dc", "#b88a3a"];

/** A one-line pennant: how far out its point is, and half of how tall it is at the pole. */
export const FELT = { long: 62, half: 10.5 } as const;
/** Where the school's name starts on it, and the felt left over and under its letters. */
export const NAME = { from: 6.4, air: 1.5 } as const;
/** Half of a capital, at a size of 1. */
export const CAPITAL = 0.36;

const pennant = once(() => ({
  one: cut(`M0 -${FELT.half}L${FELT.long} 0L0 ${FELT.half}Z`),
  two: cut("M0 -10.5L63 -7.8L58.2 0L63 7.8L0 10.5Z"),
}));

/** Everything that goes up on the wall you face. */
export function onTheWall(parts: Parts): void {
  const { state } = parts;
  const { ctx } = parts.stage;
  // In a window too short for all of it, your own frame is by itself.
  const rest = 1 - ease.soft(state.alone?.at ?? 0);
  ctx.save();
  ctx.globalAlpha *= rest;
  hang(parts, "school", state.school || null, (name) => school(parts, name));
  hang(parts, "plaque", state.plaque, (words) => plaque(parts, words));
  members(parts);
  ctx.restore();
  yours(parts);
  ctx.save();
  ctx.globalAlpha *= rest;
  bunting(parts);
  ctx.restore();
}

/** A frame for each member, and empty ones for those to come. */
function members(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx } = stage;
  const { people, frames, framesAt } = state;
  if (frames < 0.01) return;
  ctx.save();
  ctx.globalAlpha *= frames;
  FRAMES.forEach((place, i) => {
    if (people[i]) return;
    frame(parts, { ...place, ...FRAME }, i, null, framesAt + i * 0.045);
  });
  hang(parts, "people", people, (all, taken) =>
    FRAMES.forEach((place, i) => {
      const person = all[i];
      // One that was taken down, and whose frame someone else is in by now.
      if (!person || (taken && people[i])) return;
      const held = inFrame(parts, person.id, person, taken);
      frame(parts, { ...place, ...FRAME }, i, held, person.hungAt);
    }),
  );
  ctx.restore();
}

/** The school, on a felt pennant. */
function school({ stage, state }: Parts, name: string): void {
  const { ctx } = stage;
  const lines = twoLines(name.toUpperCase());
  const two = lines.length > 1;
  const size = stage.arrive(state.schoolAt);
  const felt = stage.tone(-0.12);
  ctx.save();
  ctx.translate(89, two ? 106 : 104);
  ctx.scale(size, size);
  ctx.rotate((two ? -0.01 : -0.05) + Math.sin(stage.time * 1.1) * 0.012);
  sheet(stage, two ? pennant().two : pennant().one, felt, 1.4, 0.3);
  ctx.fillStyle = PAPER.card;
  ctx.fillRect(0, -10.5, 3.4, 21);
  ctx.fillStyle = inkOn(felt);
  ctx.textAlign = "left";
  const type = two
    ? fitAll(stage, lines, 900, 6.6, 49)
    : fitPennant(stage, lines[0] ?? "");
  lines.forEach((line, i) =>
    ctx.fillText(line, NAME.from, type * (two ? (i ? 1.06 : -0.22) : 0.35)),
  );
  ctx.restore();
}

/** As big as a pennant that narrows to a point lets its last letter be; leaves the font set to it. */
export function fitPennant(stage: Stage, name: string): number {
  const { ctx } = stage;
  ctx.font = stage.font(900, 10);
  const wide = ctx.measureText(name).width / 10;
  const narrows = FELT.half / FELT.long;
  const type = Math.min(
    11,
    (FELT.half - NAME.air - NAME.from * narrows) / (CAPITAL + wide * narrows),
  );
  ctx.font = stage.font(900, type);
  return type;
}

/** The largest size up to `size` at which every line fits `room`; leaves the font set to it. */
function fitAll(
  stage: Stage,
  lines: string[],
  weight: number,
  size: number,
  room: number,
): number {
  const type = Math.min(
    ...lines.map((line) => stage.fit(line, weight, size, room)),
  );
  stage.ctx.font = stage.font(weight, type);
  return type;
}

/** The chapter and its year, in brass. */
function plaque(
  { stage, state }: Parts,
  { title, line }: { title: string; line: string },
): void {
  const { ctx } = stage;
  const size = stage.arrive(state.plaqueAt);
  const lines = twoLines(title);
  const two = lines.length > 1;
  /** Half of how tall it is. */
  const tall = two ? 11.4 : 9.5;
  ctx.save();
  ctx.translate(244, 104);
  ctx.scale(size, size);
  sheet(
    stage,
    box(-27, -tall, 54, tall * 2, 2),
    mixHex("#a4823a", PAPER.gold, 0.35 + state.light * 0.5),
    1.4,
    0.4,
  );
  ctx.strokeStyle = "rgba(41,33,9,.4)";
  ctx.lineWidth = 0.5;
  ctx.stroke(box(-25.2, 1.8 - tall, 50.4, tall * 2 - 3.6, 1.2));
  ctx.fillStyle = PAPER.goldInk;
  ctx.textAlign = "center";
  const type = fitAll(stage, lines, 700, two ? 5.8 : line ? 7 : 8.5, 46);
  if (two) {
    const first = line ? -3.6 : type * 0.35 - 3.2;
    lines.forEach((part, i) => ctx.fillText(part, 0, first + i * 5.9));
  } else ctx.fillText(title, 0, line ? -0.6 : type * 0.35);
  if (line) {
    // The year is the small print, however long the chapter's name.
    stage.fit(line, 600, Math.min(5.2, type * 0.82), 46);
    ctx.fillText(line, 0, two ? 8 : 5.6);
  }
  ctx.restore();
}

/** Your own frame, over the fire: empty while it waits for you. */
function yours(parts: Parts): void {
  hang(parts, "you", parts.state.you, (you, taken) => {
    if (!you.photo && (!you.initials || you.waiting)) keptForYou(parts);
    else frame(parts, YOURS, 0, inFrame(parts, "you", you, taken), you.hungAt);
  });
}

function keptForYou({ stage }: Parts): void {
  const { ctx, time } = stage;
  const { x, y, width, height } = YOURS;
  const glow = 0.5 + 0.5 * Math.sin(time * 2.2);
  const place = box(x, y, width, height, 1);
  ctx.save();
  ctx.fillStyle = "rgba(20,12,34,.4)";
  ctx.fill(place);
  ctx.setLineDash([2.6, 2.2]);
  ctx.strokeStyle = `rgba(239,224,196,${0.45 + 0.3 * glow})`;
  ctx.lineWidth = 0.9;
  ctx.stroke(place);
  ctx.restore();
}

/** What is in a frame: a picture, or the letters that stand in for one. */
type InFrame = { letters: string; print: HTMLCanvasElement | null };

function inFrame(
  { photos }: Parts,
  who: string,
  person: HungPerson | HungYou,
  /** Its picture is no longer asked for: what it showed last is what fades. */
  taken: boolean,
): InFrame {
  if (!taken) person.print = photos.of(who, person.photo);
  return { letters: person.initials, print: person.print ?? null };
}

/** How many letters can be read in a member's frame. Yours is big enough for all of them. */
const LETTERS = 2;

/** A picture frame, swinging as it is hung, with whoever is in it. */
function frame(
  { stage }: Parts,
  place: { x: number; y: number; width: number; height: number; edge: number },
  i: number,
  held: InFrame | null,
  hungAt: number,
): void {
  const since = stage.time - hungAt;
  if (since < 0) return;
  const { ctx } = stage;
  const { x, y, width, height, edge } = place;
  const size = stage.arrive(hungAt);
  const swing = stage.reduced
    ? 0
    : Math.exp(-since * 3) * Math.sin(since * 9) * 0.12 * (i % 2 ? 1 : -1);
  ctx.save();
  ctx.translate(x + width / 2, y - 2);
  ctx.rotate(swing);
  ctx.scale(size, size);
  ctx.translate(-width / 2, 2);
  sheet(
    stage,
    box(0, 0, width, height, 0.8),
    WOODS[i % WOODS.length] as string,
    1.7,
    0.35,
  );
  ctx.fillStyle = held ? PAPER.card : PAPER.frameDark;
  ctx.fillRect(edge, edge, width - edge * 2, height - edge * 2);
  if (held) {
    const inset = edge + 0.8;
    const wide = width - inset * 2;
    const high = height - inset * 2;
    if (held.print) ctx.drawImage(held.print, inset, inset, wide, high);
    else {
      const paper = stage.tone(-0.25);
      ctx.fillStyle = paper;
      ctx.fillRect(inset, inset, wide, high);
      const small = width < YOURS.width;
      const letters = small
        ? characters(held.letters).slice(0, LETTERS).join("")
        : held.letters;
      ctx.fillStyle = inkOn(paper);
      ctx.textAlign = "center";
      // Paper all round them, however wide they are.
      const most = wide * (small ? 0.8 : 0.74);
      const type = stage.fit(letters, 600, wide * 0.5, most);
      ctx.fillText(letters, inset + wide / 2, inset + high / 2 + type * 0.354);
    }
  }
  ctx.restore();
}

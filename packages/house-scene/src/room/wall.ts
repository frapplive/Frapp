import { mixHex } from "@repo/color";
import { PAPER, inkOn } from "../draw/colours";
import { once } from "../draw/maths";
import { box, cut, sheet } from "../draw/paper";
import type { Stage } from "../draw/stage";
import { twoLines } from "../letters";
import type { Parts } from "../scene-parts";
import type { HousePerson } from "../view";
import { bunting } from "./bunting";

/** Three frames each side of the fire, on two rows, filled from the outside in. */
const FRAMES = [0, 1].flatMap((row) =>
  [0, 1, 2].flatMap((i) => [
    { x: 86.5 + i * 17.7, y: 119.5 + row * 24 },
    { x: 257.7 - i * 17.7, y: 119.5 + row * 24 },
  ]),
);
/** How many people the wall has frames for. */
export const FRAME_COUNT = FRAMES.length;
const FRAME = { width: 15.8, height: 20.4, edge: 1.9 };
const YOURS = { x: 163.5, y: 106, width: 33, height: 41, edge: 2.6 };
const WOODS = ["#c9a24a", "#efe0c4", "#8a5a3c", "#d6c9dc", "#b88a3a"];

const pennant = once(() => ({
  one: cut("M0 -10.5L62 0L0 10.5Z"),
  two: cut("M0 -10.5L70 -7.6L64.6 0L70 7.6L0 10.5Z"),
}));

/** Everything that goes up on the wall you face. */
export function onTheWall(parts: Parts): void {
  const { state } = parts;
  if (state.school) school(parts);
  if (state.plaque) plaque(parts, state.plaque);
  if (state.frames > 0.01)
    FRAMES.forEach(({ x, y }, i) => {
      const person = state.people[i] ?? null;
      const hungAt = person?.hungAt ?? state.framesAt + i * 0.045;
      frame(parts, { x, y, ...FRAME }, i, person?.id ?? "", person, hungAt);
    });
  yours(parts);
  bunting(parts);
}

/** The school, on a felt pennant. */
function school({ stage, state }: Parts): void {
  const { ctx } = stage;
  const lines = twoLines(state.school.toUpperCase());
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
  const type = fitAll(stage, lines, 900, two ? 6.6 : 11, two ? 55 : 38);
  lines.forEach((line, i) =>
    ctx.fillText(line, 6.4, type * (two ? (i ? 1.06 : -0.22) : 0.35)),
  );
  ctx.restore();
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
  const { you } = parts.state;
  if (!you) return;
  const { x, y, width, height } = YOURS;
  if (you.photo || (you.initials && !you.waiting)) {
    frame(parts, YOURS, 0, "you", you, you.hungAt);
    return;
  }
  const { ctx, time } = parts.stage;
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

/** A picture frame, swinging as it is hung, with whoever is in it. */
function frame(
  { stage, photos }: Parts,
  place: { x: number; y: number; width: number; height: number; edge: number },
  i: number,
  who: string,
  person: Pick<HousePerson, "initials" | "photo"> | null,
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
  ctx.fillStyle = person ? PAPER.card : PAPER.frameDark;
  ctx.fillRect(edge, edge, width - edge * 2, height - edge * 2);
  if (person) {
    const inset = edge + 0.8;
    const wide = width - inset * 2;
    const high = height - inset * 2;
    const photo = photos.of(who, person.photo);
    if (photo) ctx.drawImage(photo, inset, inset, wide, high);
    else {
      const paper = stage.tone(-0.25);
      ctx.fillStyle = paper;
      ctx.fillRect(inset, inset, wide, high);
      ctx.fillStyle = inkOn(paper);
      ctx.textAlign = "center";
      const type = stage.fit(person.initials, 600, wide * 0.5, wide - 2);
      ctx.fillText(
        person.initials,
        inset + wide / 2,
        inset + high / 2 + type * 0.354,
      );
    }
  }
  ctx.restore();
}

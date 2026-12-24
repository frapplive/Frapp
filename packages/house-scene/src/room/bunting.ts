import { PAPER, inkOn } from "../draw/colours";
import { clamp, closing, lerp } from "../draw/maths";
import { cut, sheet } from "../draw/paper";
import type { Stage } from "../draw/stage";
import { CLOSES_UP, type Letter, breakLines, place, wordsOf } from "../letters";
import type { Parts } from "../scene-parts";
import type { HungString } from "../state";

/** The middle of the name, on the wall. */
const MIDDLE = 66;
/** How far a string hangs down in its middle, from about where its flags begin; less with small letters on it. */
const SAG = 5;
/** Its nails: how far past the flags, and how far over them. */
const NAIL = { out: 3, up: 2 };
/** What a flag that is taken down falls onto: the school's pennant and the plaque, your frame, or the mantel. */
const UNDER = { school: 93, you: 106, mantel: 150 };
/** How long one falls at most, in seconds, and how fast. */
const FALLS = 0.6;
const PULL = 150;
/** One line to the next, in letters. */
const LEADING = 1.56;
/** A space between words, in letters. */
const GAP = 0.55;

const cells = (line: Letter[][]): number =>
  line.reduce((sum, word) => sum + word.length, 0) + (line.length - 1) * GAP;

/** One flag, `size` tall and hanging from its middle. */
const flagShape = (size: number): Path2D => {
  const half = size * 0.46;
  const drop = size * 1.14;
  return cut(
    `M${-half} 0H${half}V${drop * 0.8}L0 ${drop}L${-half} ${drop * 0.8}Z`,
  );
};

/** How far the empty name has faded in or out. Someone on their way through to the app has none to give. */
export function fadeBlank({ stage, state }: Parts, empty: boolean): number {
  const to = empty && !state.dash ? 1 : 0;
  state.blank = lerp(state.blank, to, closing(stage.elapsed, 7));
  return state.blank;
}

/** The chapter's name on a string, a flag to a letter. */
export function bunting(parts: Parts): void {
  const { stage, state } = parts;
  const { ctx, time, tone } = stage;
  const { lines, size } = breakLines(wordsOf(state.name), (tried) =>
    Math.min(
      166 / Math.max(...tried.map(cells)),
      (tried.length > 2 ? 53 : 58) / (tried.length * LEADING),
      25,
    ),
  );

  const blank = fadeBlank(parts, !lines.length);
  if (blank > 0.02) empty(stage, blank);

  const fills = [tone(0.02), tone(0.32), tone(-0.2)] as const;
  const ink = inkOn(tone(0));
  const leading = size * LEADING;
  const top = MIDDLE - (lines.length * leading) / 2;
  const sag = SAG * Math.min(1, size / 22);
  // As long as its own word, or as the ones over it: its ends would lie on their letters.
  let long = 0;
  const rows = lines.map((line, row) => {
    long = Math.max(long, cells(line) * size + 10);
    return { line, y: top + row * leading, long, sag };
  });
  strings(parts, rows);
  let count = 0;
  rows.forEach(({ line, y, long }) => {
    const left = 180 - (cells(line) * size) / 2;
    let x = left;
    for (const word of line) {
      for (const letter of word) {
        const at = place(
          letter,
          x + size / 2,
          hangs(x + size / 2, y, long, sag),
          size,
          stage.elapsed,
        );
        const since = time - letter.born;
        if (since >= 0) {
          const settling = Math.exp(-since * 2.6);
          const swing =
            Math.sin(since * 8.5) *
              settling *
              0.85 *
              (letter.lean > 0.5 ? 1 : -1) +
            Math.sin(time * 1.4 + at.x * 0.05) * 0.03 * (1 - settling) +
            // One after the other, and never one into the next.
            state.gust * Math.sin(time * 13 + at.x * 0.02) * 0.3;
          ctx.save();
          ctx.translate(at.x, at.y);
          ctx.rotate(stage.reduced ? 0 : swing);
          ctx.scale(1, stage.arrive(letter.born, 0.32));
          flag(
            stage,
            letter.character,
            at.size,
            fills[(count % 3) as 0 | 1 | 2],
            ink,
          );
          ctx.restore();
        }
        x += size;
        count++;
      }
      x += size * GAP;
    }
  });

  const under =
    state.school || state.plaque
      ? UNDER.school
      : state.you || state.frames
        ? UNDER.you
        : UNDER.mantel;
  state.falling = state.falling.filter(({ at, fell, lean, character }) => {
    if (!at || stage.reduced) return false;
    const since = time - fell;
    const down = PULL * since * since;
    // Gone by the time it would lie across what hangs under it.
    const room = Math.max(4, under - at.y - at.size * 1.14);
    const left = Math.min(1 - down / room, 1 - since / FALLS);
    if (left <= 0) return false;
    ctx.save();
    ctx.globalAlpha *= clamp(left * 1.6);
    ctx.translate(at.x + (lean - 0.5) * 30 * since, at.y + down);
    ctx.rotate((lean - 0.5) * 5 * since);
    flag(stage, character, at.size, fills[0], ink);
    ctx.restore();
    return true;
  });
}

/**
 * The strings go with the flags on them. One more line comes down from the
 * line over it, and one that isn't needed goes back up into that.
 */
function strings(
  { stage, state }: Parts,
  wanted: readonly Omit<HungString, "shown">[],
): void {
  const { ctx } = stage;
  const { strings: up } = state;
  const t = closing(stage.elapsed, CLOSES_UP);
  wanted.forEach((to, row) => {
    const over = up[row - 1];
    if (!up[row]) up.push(over ? { ...over } : { ...to, shown: 0 });
  });
  state.strings = up.filter((line, row) => {
    const to = wanted[Math.min(row, wanted.length - 1)] ?? line;
    line.y = lerp(line.y, to.y, t);
    line.long = lerp(line.long, to.long, t);
    line.sag = lerp(line.sag, to.sag, t);
    line.shown = lerp(line.shown, row < wanted.length ? 1 : 0, t);
    if (line.shown < 0.02) return row < wanted.length;
    ctx.save();
    ctx.globalAlpha *= line.shown;
    string(stage, line.y, line.long, line.sag);
    ctx.restore();
    return true;
  });
}

/** A string of blank flags, where the name will go. */
function empty(stage: Stage, alpha: number): void {
  const { ctx, time } = stage;
  const y = MIDDLE - 16;
  const shape = flagShape(22);
  ctx.save();
  ctx.globalAlpha *= alpha;
  string(stage, y, 166, SAG);
  for (let i = 0; i < 7; i++) {
    const u = (i + 0.5) / 7;
    ctx.save();
    const x = 97 + 166 * u;
    ctx.translate(x, hangs(x, y, 166, SAG));
    ctx.rotate(Math.sin(time * 1.3 + i * 0.6) * 0.035);
    ctx.fillStyle = "rgba(20,12,34,.34)";
    ctx.fill(shape);
    ctx.setLineDash([2.4, 2]);
    ctx.strokeStyle = "rgba(239,224,196,.42)";
    ctx.lineWidth = 0.8;
    ctx.stroke(shape);
    ctx.restore();
  }
  ctx.restore();
}

function flag(
  stage: Stage,
  character: string,
  size: number,
  fill: string,
  ink: string,
): void {
  const { ctx } = stage;
  sheet(stage, flagShape(size), fill, 1.5, 0.34);
  // The fold over the string.
  ctx.fillStyle = "rgba(20,10,20,.14)";
  ctx.fillRect(-size * 0.46, 0, size * 0.92, size * 0.09);
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  stage.fit(character.toUpperCase(), 900, size * 0.66, size * 0.86);
  ctx.fillText(character.toUpperCase(), 0, size * 0.74);
}

/** How low a string is at `x`: one curve from nail to nail, so it has no corner in it. */
function hangs(x: number, y: number, long: number, sag: number): number {
  const out = (x - 180) / (long / 2 + NAIL.out);
  return y - NAIL.up + (sag + NAIL.up) * (1 - out * out);
}

function string({ ctx }: Stage, y: number, long: number, sag: number): void {
  const nails = [-1, 1].map((side) => 180 + side * (long / 2 + NAIL.out));
  const [left = 0, right = 0] = nails;
  ctx.strokeStyle = PAPER.cream;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(left, y - NAIL.up);
  // The same curve: its corner point is twice as low as its middle.
  ctx.quadraticCurveTo(180, y + sag * 2 + NAIL.up, right, y - NAIL.up);
  ctx.stroke();
  ctx.fillStyle = PAPER.cream;
  for (const x of nails) {
    ctx.beginPath();
    ctx.arc(x, y - NAIL.up, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

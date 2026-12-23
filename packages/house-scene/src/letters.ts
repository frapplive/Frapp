import { closing, lerp } from "./draw/maths";

/** One letter of the name on the wall. Each is its own piece of paper. */
export type Letter = {
  character: string;
  /** Scene seconds when it goes up; in the future while it waits its turn. */
  born: number;
  /** 0 to 1: which way this one swings and falls. */
  lean: number;
  /** Where it hangs, once it has been placed. */
  at: { x: number; y: number; size: number } | null;
  /** The line it is on, where changing lines means going up again. */
  row?: number;
};

export type FallingLetter = Letter & { fell: number };

/** The longest name that is hung letter by letter. A longer one is cut short on the wall, never in the app. */
const LONGEST = 64;
/** Between one letter going up and the next. */
const TURN = 0.03;

const splitter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter()
    : null;

/** What a reader calls the letters: an accent or a joined emoji stays in one piece. */
export const characters = (text: string): string[] =>
  splitter ? Array.from(splitter.segment(text), (s) => s.segment) : [...text];

let made = 0;

/**
 * The letters for `name`, keeping the ones that are already up. What was typed
 * stays put, what is new goes up one after another, and what was deleted falls.
 */
export function spell(
  up: readonly Letter[],
  name: string,
  now: number,
): { letters: Letter[]; fallen: FallingLetter[] } {
  const wanted = characters(name.replace(/\s+/g, " ").trimStart()).slice(
    0,
    LONGEST,
  );
  let same = 0;
  while (
    same < wanted.length &&
    same < up.length &&
    up[same]?.character === wanted[same]
  )
    same++;
  return {
    letters: [
      ...up.slice(0, same),
      ...wanted.slice(same).map((character, i) => ({
        character,
        born: now + i * TURN,
        lean: ((++made * 7919) % 97) / 97,
        at: null,
      })),
    ],
    fallen: up
      .slice(same)
      .filter((letter) => letter.character !== " ")
      .map((letter) => ({ ...letter, fell: now })),
  };
}

export function wordsOf(letters: readonly Letter[]): Letter[][] {
  const words: Letter[][] = [];
  let word: Letter[] | null = null;
  for (const letter of letters) {
    if (letter.character === " ") word = null;
    else if (word) word.push(letter);
    else words.push((word = [letter]));
  }
  return words;
}

export type Lines = { lines: Letter[][][]; size: number };

/** How much bigger the letters must get for another line to be worth it. */
const WORTH = 1.04;

/**
 * The way of breaking the words into at most three lines that lets the letters
 * be biggest. `sizeFor` says how big they can be on a given set of lines.
 */
export function breakLines(
  words: Letter[][],
  sizeFor: (lines: Letter[][][]) => number,
): Lines {
  if (!words.length) return { lines: [], size: 0 };
  const whole = [words];
  let best: Lines = { lines: whole, size: sizeFor(whole) };
  const consider = (...cuts: number[]) => {
    const edges = [0, ...cuts, words.length];
    const lines = edges
      .slice(1)
      .map((end, i) => words.slice(edges[i] as number, end));
    const size = sizeFor(lines);
    if (size > best.size * WORTH) best = { lines, size };
  };
  for (let last = 1; last < words.length; last++) {
    consider(last);
    for (let first = 1; first < last; first++) consider(first, last);
  }
  return best;
}

/** Slides a letter toward its place, so a line that gets fuller closes up rather than jumps. */
export function place(
  letter: Letter,
  x: number,
  y: number,
  size: number,
  seconds: number,
): { x: number; y: number; size: number } {
  if (!letter.at) letter.at = { x, y, size };
  else {
    const t = closing(seconds, 14);
    letter.at.x = lerp(letter.at.x, x, t);
    letter.at.y = lerp(letter.at.y, y, t);
    letter.at.size = lerp(letter.at.size, size, t);
  }
  return letter.at;
}

/** A long name on two lines, split where the lines come out most even. */
export function twoLines(text: string): string[] {
  const words = text.trim().split(/\s+/);
  if (text.length < 17 || words.length < 2) return [text];
  let best: { longest: number; lines: string[] } | null = null;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const longest = Math.max(...lines.map((line) => line.length));
    if (!best || longest < best.longest) best = { longest, lines };
  }
  return best?.lines ?? [text];
}

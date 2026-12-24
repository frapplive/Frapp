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
/** Between one letter going up and the next, and between the first and the last however many there are. */
const TURN = 0.03;
const ALL = 0.6;

const splitter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter()
    : null;

/** What a reader calls the letters: an accent or a joined emoji stays in one piece. */
export const characters = (text: string): string[] =>
  splitter ? Array.from(splitter.segment(text), (s) => s.segment) : [...text];

/**
 * What of a name is hung a pennant to a letter: letters, digits and "&". A
 * comma on a flag of its own looks like a slip. What joins two words, such as
 * a hyphen, is where one ends and the next begins; the rest is left out.
 */
export const onPennants = (name: string): string =>
  characters(name.replace(/[-\u2010-\u2015/_+|:;,]/g, " "))
    .filter((character) => /^[\p{L}\p{N}&\s]/u.test(character))
    .join("");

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
  const fresh = wanted.slice(same);
  const turn = Math.min(TURN, ALL / fresh.length);
  return {
    letters: [
      ...up.slice(0, same),
      ...fresh.map((character, i) => ({
        character,
        born: now + i * turn,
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

/** How fast what is on the wall closes up round what is new: the share of the way left, a second. */
export const CLOSES_UP = 14;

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
    const t = closing(seconds, CLOSES_UP);
    letter.at.x = lerp(letter.at.x, x, t);
    letter.at.y = lerp(letter.at.y, y, t);
    letter.at.size = lerp(letter.at.size, size, t);
  }
  return letter.at;
}

/** Its words on two lines, split where the lines come out most even. */
function evenly(words: string[]): string[] {
  let best: { longest: number; lines: string[] } | null = null;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const longest = Math.max(...lines.map((line) => line.length));
    if (!best || longest < best.longest) best = { longest, lines };
  }
  return best?.lines ?? words;
}

const wordsIn = (text: string): string[] => text.trim().split(/\s+/);

/** A long name on two lines. */
export function twoLines(text: string): string[] {
  const words = wordsIn(text);
  return text.length < 17 || words.length < 2 ? [text] : evenly(words);
}

/** Something written in a given space: the largest it may be, the smallest that can still be read, and whether there is height for a second line. */
export type Space = {
  room: number;
  largest: number;
  smallest: number;
  two: boolean;
};

/**
 * `text` in the space there is: smaller until it fits, then on two lines, and
 * only when that is still too small to read is the end cut off. `wide` is how
 * wide something is at a size of 1.
 */
export function written(
  text: string,
  wide: (text: string) => number,
  { room, largest, smallest, two }: Space,
): { lines: string[]; size: number } {
  const words = two ? wordsIn(text) : [text];
  for (const lines of words.length > 1 ? [[text], evenly(words)] : [[text]]) {
    const size = Math.min(largest, room / Math.max(...lines.map(wide)));
    if (size >= smallest) return { lines, size };
  }
  const fits = (line: string) => wide(line) * smallest <= room;
  const start = (count: number) => words.slice(0, count).join(" ");
  // As many whole words as fit on the first line, and at least one.
  let first = 1;
  while (first < words.length - 1 && fits(start(first + 1))) first++;
  const lines = [start(first), words.slice(first).join(" ")].filter(Boolean);
  return { lines: lines.map((line) => cutShort(line, fits)), size: smallest };
}

/** As much of `line` as fits, ending in an ellipsis when that isn't all of it. */
function cutShort(line: string, fits: (line: string) => boolean): string {
  if (fits(line)) return line;
  const all = characters(line);
  const cut = (count: number) =>
    `${all.slice(0, count).join("").trimEnd()}\u2026`;
  let count = all.length - 1;
  while (count > 1 && !fits(cut(count))) count--;
  return cut(count);
}

/** The arithmetic every part of the drawing uses. */

export const TAU = Math.PI * 2;

export const clamp = (value: number, low = 0, high = 1): number =>
  value < low ? low : value > high ? high : value;

export const lerp = (from: number, to: number, t: number): number =>
  from + (to - from) * t;

/** How far `t` is from `start` to `end`, 0 to 1. */
export const span = (t: number, start: number, end: number): number =>
  clamp((t - start) / (end - start));

/** The share of the way left that `seconds` closes, at `rate` a second. */
export const closing = (seconds: number, rate: number): number =>
  1 - Math.exp(-seconds * rate);

/** Something following a target: where it is, and how fast it is going. */
export type Follower = { at: number; speed: number };

/**
 * Moves a follower on toward `target`. It starts from rest and lands without
 * going past, however often the target moves on the way; `pull` is how hard
 * it is drawn there. The sum is exact, so a late picture doesn't throw it.
 */
export function follow(
  follower: Follower,
  target: number,
  seconds: number,
  pull: number,
): void {
  const left = follower.at - target;
  const push = (follower.speed + pull * left) * seconds;
  const fade = Math.exp(-pull * seconds);
  follower.at = target + (left + push) * fade;
  follower.speed = (follower.speed - pull * push) * fade;
}

/** How hard something settles into a new place, or one of two things to do is made way for: it takes a good third of a second. */
const TURNS = 12;

/** On its way to `target`, or there already when nobody has seen it yet (`last` is null). */
export function settle(
  last: Follower | null,
  target: number,
  seconds: number,
): Follower {
  if (!last) return { at: target, speed: 0 };
  follow(last, target, seconds, TURNS);
  return last;
}

/**
 * One of two ways to show something, and never at rest in between: 1 while
 * `on`, 0 while not, and on its way right after that changes. `last` is where
 * it was, or null when nobody has seen it yet.
 */
export const turn = (
  last: Follower | null,
  on: boolean,
  seconds: number,
): Follower => settle(last, on ? 1 : 0, seconds);

export type Ease = (t: number) => number;

export const ease = {
  line: (t) => t,
  in: (t) => t * t * t,
  out: (t) => 1 - Math.pow(1 - t, 3),
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  soft: (t) => t * t * (3 - 2 * t),
  /** Past its place and back, for paper that is put up. */
  back: (t) => {
    const over = 1.7;
    return Math.max(
      0,
      1 + (over + 1) * Math.pow(t - 1, 3) + over * Math.pow(t - 1, 2),
    );
  },
} satisfies Record<string, Ease>;

/** The way a follower goes with something `length` seconds long, as a curve: the two keep together. */
export const following = (pull: number, length: number): Ease => {
  const way = (t: number) =>
    1 - (1 + pull * length * t) * Math.exp(-pull * length * t);
  const all = way(1);
  return (t) => way(t) / all;
};

/** The same "random" numbers every time, so the trees never move between visits. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Builds something once, the first time it is asked for. A path needs a canvas, which an import may not have. */
export function once<T>(make: () => T): () => T {
  let made: { value: T } | null = null;
  return () => (made ??= { value: make() }).value;
}

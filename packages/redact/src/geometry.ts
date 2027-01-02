/**
 * Redaction geometry for backwork bulk upload (#3499).
 *
 * Every box is in **page units at scale 1, origin top-left**: the coordinate
 * space of a pdf.js viewport built with `{ scale: 1 }`, so it already includes
 * the page's own rotation. The editor converts pointer positions into this
 * space and the flattener scales out of it, so a box drawn at one zoom burns
 * in at the same spot at any render resolution.
 */
export type Box = { x: number; y: number; width: number; height: number };

/** Boxes keyed by 1-based page number, the way pdf.js numbers pages. */
export type BoxesByPage = Record<number, Box[]>;

/** A box found for the uploader. `member` is the full name of someone in the chapter. */
export type FoundBox = Box & { why: "member" | "other" };

/** Smallest box the editor keeps; a click without a drag draws nothing. */
export const MIN_BOX_SIZE = 4;

/** The box spanned by two corners, in either drag direction. */
export function boxFromCorners(
  a: { x: number; y: number },
  b: { x: number; y: number },
): Box {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

/** Keeps a box on the page, shrinking it where it hangs off an edge. */
export function clampBox(box: Box, pageWidth: number, pageHeight: number): Box {
  const x = Math.min(Math.max(box.x, 0), pageWidth);
  const y = Math.min(Math.max(box.y, 0), pageHeight);
  const right = Math.min(Math.max(box.x + box.width, 0), pageWidth);
  const bottom = Math.min(Math.max(box.y + box.height, 0), pageHeight);
  return { x, y, width: right - x, height: bottom - y };
}

/**
 * True when the boxes overlap or touch once `a` is grown by `margin` on every
 * side. Touching counts: the text filter treats a word that grazes a box as
 * covered, because a partial overlap is exactly where a name leaks.
 */
export function boxesIntersect(a: Box, b: Box, margin = 0): boolean {
  return (
    a.x - margin <= b.x + b.width &&
    a.x + a.width + margin >= b.x &&
    a.y - margin <= b.y + b.height &&
    a.y + a.height + margin >= b.y
  );
}

/** A finger swiped along a name covers a line this tall, in page units. */
const SWIPE_HEIGHT = 16;

/**
 * A drag over a page: one that starts on a box moves it, and any other covers
 * what it passes over. Null for one too short to have meant either.
 */
export function dragBox(
  boxes: readonly Box[],
  [from, to]: readonly [{ x: number; y: number }, { x: number; y: number }],
  size: { width: number; height: number },
  /** A finger's path along a name is a line with no height of its own. */
  swipe: boolean,
): { box: Box; rest: Box[] } | null {
  const held = boxes.find((box) =>
    boxesIntersect(box, { ...from, width: 0, height: 0 }),
  );
  if (held) {
    const along = (at: number, by: number, room: number) =>
      Math.min(Math.max(at + by, 0), Math.max(room, 0));
    return {
      box: {
        ...held,
        x: along(held.x, to.x - from.x, size.width - held.width),
        y: along(held.y, to.y - from.y, size.height - held.height),
      },
      rest: boxes.filter((box) => box !== held),
    };
  }
  const drawn = boxFromCorners(from, to);
  const short = swipe ? Math.max(0, SWIPE_HEIGHT - drawn.height) : 0;
  const box = clampBox(
    { ...drawn, y: drawn.y - short / 2, height: drawn.height + short },
    size.width,
    size.height,
  );
  return box.width < MIN_BOX_SIZE || box.height < MIN_BOX_SIZE
    ? null
    : { box, rest: [...boxes] };
}

/** The boxes with more added, one that lands on others taking them in. */
export function joinBoxes<B extends Box>(
  boxes: readonly B[],
  more: readonly B[],
): B[] {
  return more.reduce<B[]>(
    (all, box) => {
      const under = all.filter((other) => boxesIntersect(other, box));
      const joined = under.reduce<B>((one, other) => {
        const x = Math.min(one.x, other.x);
        const y = Math.min(one.y, other.y);
        return {
          ...one,
          x,
          y,
          width: Math.max(one.x + one.width, other.x + other.width) - x,
          height: Math.max(one.y + one.height, other.y + other.height) - y,
        };
      }, box);
      return [...all.filter((other) => !under.includes(other)), joined];
    },
    [...boxes],
  );
}

export function countBoxes(boxes: BoxesByPage): number {
  return Object.values(boxes).reduce((sum, list) => sum + list.length, 0);
}

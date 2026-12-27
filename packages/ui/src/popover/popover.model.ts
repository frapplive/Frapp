import { space } from "@repo/theme/tokens";

/** A box on the screen, in window coordinates. */
export type Box = { x: number; y: number; width: number; height: number };

/** How far the bubble stands off its pill. */
export const BESIDE_GAP = space[2];

/** Whether something `height` tall opens over `thing` (`besideTop`). */
export function opensOver(
  thing: Pick<Box, "y" | "height">,
  height: number,
  ceiling: number,
  floor: number,
  over = false,
): boolean {
  const roomBelow = floor - (thing.y + thing.height + BESIDE_GAP);
  const roomAbove = thing.y - BESIDE_GAP - ceiling;
  const fitsBelow = height <= roomBelow;
  return height <= roomAbove
    ? over || !fitsBelow
    : !fitsBelow && roomAbove > roomBelow;
}

/**
 * How far down something `height` tall opens beside `thing`, off it by the
 * gap: under it by default, over it when only that fits (`over` asks for
 * over it first), otherwise on the side with more room, pulled back between
 * `ceiling` and `floor`.
 */
export function besideTop(
  thing: Pick<Box, "y" | "height">,
  height: number,
  ceiling: number,
  floor: number,
  over = false,
): number {
  const y = opensOver(thing, height, ceiling, floor, over)
    ? thing.y - BESIDE_GAP - height
    : thing.y + thing.height + BESIDE_GAP;
  return Math.min(Math.max(y, ceiling), Math.max(ceiling, floor - height));
}

/**
 * Which of the thing's edges the bubble lines up with: a value's end, a
 * page's own word at its start.
 */
export type BesideAlign = "start" | "middle" | "end";

/**
 * Where a picker's bubble goes (its top left corner): right under its pill
 * and lined up with the pill's trailing edge, as Apple Calendar's time and
 * date open under the value tapped, or right over the pill when there is
 * no room under it (a field near the foot of a sheet). Always kept inside
 * the window's insets, so no day or wheel is cut off.
 */
export function besidePosition(
  pill: Box,
  bubble: { width: number; height: number },
  frame: { width: number; height: number },
  inset: { top: number; bottom: number; side: number },
  align: BesideAlign = "end",
): { left: number; top: number } {
  const start = {
    start: pill.x,
    middle: pill.x + (pill.width - bubble.width) / 2,
    end: pill.x + pill.width - bubble.width,
  }[align];
  const left = Math.min(
    Math.max(start, inset.side),
    Math.max(inset.side, frame.width - inset.side - bubble.width),
  );
  const top = besideTop(
    pill,
    bubble.height,
    inset.top,
    frame.height - inset.bottom,
  );
  return { left, top };
}

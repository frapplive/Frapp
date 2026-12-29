import { z } from 'zod';

/**
 * How a record longer than one result is read: in parts, each cut where the
 * text breaks, asked for by number. The same record always comes apart the
 * same way, so part 2 starts where part 1 ended.
 */

/** The most a part may be asked for; no record runs to this many. */
const MAX_PART = 200;

/** Which part of a long record the model wants. */
export function partArg(of: string) {
  return z
    .number()
    .int()
    .min(1)
    .max(MAX_PART)
    .default(1)
    .describe(
      `Which part of ${of}, counted from 1. The result says how many parts there are.`,
    );
}

/** Where `text` is cut so its first piece is at most `room` characters. */
export function cutPoint(text: string, room: number): number {
  const half = Math.floor(room / 2);
  const line = text.lastIndexOf('\n', room);
  if (line > half) return line;
  const space = text.lastIndexOf(' ', room);
  if (space > half) return space;
  // No break in half a part: never between the halves of one character.
  return /[\uD800-\uDBFF]/.test(text[room - 1]) ? room - 1 : room;
}

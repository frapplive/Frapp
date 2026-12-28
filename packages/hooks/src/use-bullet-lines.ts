import { useRef, useState } from "react";
import {
  bulletJoinUp,
  bulletLinesOf,
  bulletSplit,
  bulletTextOf,
} from "@repo/validation";

/** A line, and where in it the caret goes. */
type Landing = { focus: number; caret: number };

/**
 * Lines being written, one to each of a section's points. The value is the
 * section's text, one line each, blank ones dropped, while a blank line being
 * typed in stays among `lines`.
 */
export function useBulletLines(
  value: string,
  onChange: (value: string) => void,
) {
  const [lines, setLines] = useState(() => bulletLinesOf(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    // The text changed from outside (Load their version, Cancel): take it.
    setSeen(value);
    if (value !== bulletTextOf(lines)) setLines(bulletLinesOf(value));
  }
  const landing = useRef<Landing | null>(null);

  const commit = (next: string[], to?: Landing) => {
    setLines(next);
    const text = bulletTextOf(next);
    setSeen(text);
    if (text !== value) onChange(text);
    if (to) landing.current = to;
  };
  const put = (index: number, made: string[], to?: Landing) => {
    const next = [...lines];
    next.splice(index, 1, ...made);
    commit(next, to);
  };

  return {
    lines,
    /** Where the last change put the caret, once, for when its lines draw. */
    landed: () => {
      const to = landing.current;
      landing.current = null;
      return to;
    },
    type: (index: number, typed: string) => put(index, [typed]),
    /** A block of lines in one line's place: a point each, their marks off. */
    paste: (
      index: number,
      block: string,
      { before = "", after = "" }: { before?: string; after?: string } = {},
    ) => {
      const made = bulletLinesOf(block);
      made[0] = before + made[0];
      const last = made.length - 1;
      const caret = made[last]!.length;
      made[last] += after;
      put(index, made, { focus: index + last, caret });
    },
    /** Return, over whatever is picked in the line. */
    split: (index: number, start: number, end = start) => {
      const line = lines[index] ?? "";
      const cut = [...lines];
      cut[index] = line.slice(0, start) + line.slice(end);
      const done = bulletSplit(cut, index, start);
      commit(done.lines, done);
    },
    /** Backspace at a line's start. False on the first, with none above it. */
    joinUp: (index: number) => {
      const done = bulletJoinUp(lines, index);
      if (done) commit(done.lines, done);
      return done !== null;
    },
    /** One more at the foot, or the index of the blank one waiting there. */
    add: () => {
      const last = lines.length - 1;
      if (!lines[last]?.trim()) return last;
      commit([...lines, ""], { focus: last + 1, caret: 0 });
      return null;
    },
  };
}

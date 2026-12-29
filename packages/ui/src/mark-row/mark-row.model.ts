import type { MarkedChapter } from "../chapter-mark/chapter-mark.model";

export type MarkRowProps = {
  chapters: readonly MarkedChapter[];
  /** How many marks before the rest are counted: "+3". */
  shown: number;
  /** `small` at a row's end, `wide` on a tile of its own. */
  size?: "small" | "wide";
};

/** The marks a row draws, and how many it only counts. */
export function marksShown<T>(all: readonly T[], shown: number) {
  // One more than fits is drawn rather than counted as "+1".
  const marks = all.length > shown + 1 ? all.slice(0, shown) : all;
  return { marks, more: all.length - marks.length };
}

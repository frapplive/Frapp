import { plateOf } from "@repo/theme/paper";
import {
  chapterMarkDrawn,
  type MarkedChapter,
} from "../chapter-mark/chapter-mark.model";

export type ChapterTileProps = {
  chapter: MarkedChapter & { color: string };
  /** "4 of 6", or "4" where nothing was asked. */
  count: string;
  /**
   * How much of what was asked has come, from 0 to 1. `null` where nothing
   * was asked, so there is nothing to fill.
   */
  share: number | null;
  /** It is open beside the page. */
  current?: boolean;
  /** Reads the names behind the count. Without it the tile is only read. */
  track?: string;
};

/** What a tile is cut from, and whether it is lit: worked out once for both. */
export function chapterTileDrawn({ chapter, count, share }: ChapterTileProps) {
  const { name, mark_text, color } = chapter;
  const { stub, near, far, ink } = plateOf(color);
  const full = share !== null && share >= 1;
  return {
    letters: chapterMarkDrawn({ name, text: mark_text }).letters,
    stub,
    near,
    /** The dark of it, lit from its near corner. */
    light: `linear-gradient(135deg, ${near}, ${far})`,
    full,
    /** What is still to come has a line to fill along the foot. */
    fills: full ? null : share,
    picks: { ink: full ? ink : undefined } as const,
    spoken: `${name}, ${count}`,
  };
}

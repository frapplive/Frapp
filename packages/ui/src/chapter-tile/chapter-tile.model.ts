import {
  chapterPlate,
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
  const { letters, stub, near, far, ink } = chapterPlate(chapter);
  const full = share !== null && share >= 1;
  return {
    letters,
    stub,
    near,
    /** The dark of it, lit from its near corner. */
    light: `linear-gradient(135deg, ${near}, ${far})`,
    full,
    /** What is still to come has a line to fill along the foot. */
    fills: full ? null : share,
    picks: { ink: full ? ink : undefined } as const,
    spoken: `${chapter.name}, ${count}`,
  };
}

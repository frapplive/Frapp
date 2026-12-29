import {
  chapterPlate,
  type MarkedChapter,
} from "../chapter-mark/chapter-mark.model";

export type ChapterTagProps = {
  /** The chapter or council someone speaks for. */
  chapter: MarkedChapter;
  /** What they do there: "Social chair". None once they no longer do it. */
  role?: string | null;
};

/** The tag is a ticket cut small: a bright stub, then the same color dark. */
export function chapterTagDrawn({ chapter, role }: ChapterTagProps) {
  const { letters, stub, near, ink } = chapterPlate(chapter);
  return {
    letters,
    stub,
    near,
    picks: { ink } as const,
    /** Letters alone say little out loud, so it is the chapter's whole name. */
    spoken: [role, chapter.name].filter(Boolean).join(", "),
  };
}

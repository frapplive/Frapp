import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import type { PointWords } from "@repo/validation";
import { useCurrentChapter } from "./use-chapters";

/**
 * The chapter's own word for a point (#6531, #7551): "merit" and "merits"
 * where the chapter set them on Settings › Chapter profile › Vocabulary,
 * "point" and "points" otherwise (a blank word reads the default). Every
 * new-tree screen that counts points reads it here and hands it to the copy
 * in `@repo/validation` (`point-words`), `@repo/formatting` (`formatPoints`)
 * and this package, since a constant can't read the chapter.
 *
 * Specs mock it at its own path (`@repo/hooks/use-point-words`).
 */

/** The chapter's words for a point from its member view, the default until read. */
export function pointWordsOf(
  chapter: Parameters<typeof memberViewVocabulary>[0],
): PointWords {
  const vocabulary = memberViewVocabulary(chapter);
  return {
    point: vocab("point", vocabulary),
    points: vocab("points", vocabulary),
  };
}

/** The chapter's words for a point, from the member view every member reads. */
export function usePointWords(): PointWords {
  return pointWordsOf(useCurrentChapter().data);
}

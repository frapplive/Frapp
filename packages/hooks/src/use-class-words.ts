import { useMemo } from "react";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { useCurrentChapter } from "./use-chapters";

/**
 * The chapter's own words for a class and for a member's place in its order:
 * "Pledge class" and "Fraternal order" for one chapter, "Line" and "Line
 * number" for the next. Draw a word as typed, in a heading or a label, never
 * inflected (`people-settings-copy.ts`). A shared constant can't read the
 * chapter, so where only a constant is at hand the word is "class" (#8818).
 *
 * Specs mock it at its own path (`@repo/hooks/use-class-words`).
 */
export function useClassWords(): { classTerm: string; orderTerm: string } {
  const chapter = useCurrentChapter().data;
  return useMemo(() => {
    const words = memberViewVocabulary(chapter);
    return {
      classTerm: vocab("class", words),
      orderTerm: vocab("order", words),
    };
  }, [chapter]);
}

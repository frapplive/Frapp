import { useMemo } from "react";
import type {
  ConversationBackground,
  DrawnChatBackground,
} from "@repo/chat-core/chat-backgrounds";
import { chapterMarkFor } from "./chapter-identity";
import { useCurrentChapter } from "./use-chapters";

/**
 * A background with the chapter's letters, which the Letters one writes: its
 * mark as text (`chapterMarkFor`, the rule every crest reads), so a chapter
 * whose organization keeps letters off shows its initials. None until the
 * chapter has loaded.
 */
export function useLetteredBackground(
  background: ConversationBackground | null,
): DrawnChatBackground | null {
  const { data } = useCurrentChapter();
  return useMemo(() => {
    if (background?.kind !== "paint") return background;
    return { ...background, letters: data ? chapterMarkFor(data).text : "" };
  }, [background, data]);
}

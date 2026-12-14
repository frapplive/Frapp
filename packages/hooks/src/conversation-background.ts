import { useMemo } from "react";
import {
  conversationBackgroundOf,
  type ConversationBackground,
} from "@repo/chat-core/chat-backgrounds";
import { chapterMarkFor } from "./chapter-identity";
import { useChatBackground } from "./use-chat-background";
import { useCurrentChapter } from "./use-chapters";

/**
 * What the new chat on web and the phone draw behind a conversation's
 * messages (#3973, kept in the new look by Paul's pick of 2026-12-03 on
 * #6450): the channel's own background, else the chapter default, else
 * plain; Holiday in season, and Hanukkah's blue on its dates.
 * `useChatBackground` resolves all of that, and `conversationBackgroundOf`
 * (`@repo/chat-core/chat-backgrounds`) turns it into what to draw. `null` is
 * plain, and also the answer until the read resolves and on any failure: a
 * background is decoration and never holds up the conversation.
 */
export function useConversationBackground(
  channelId: string | null,
): ConversationBackground | null {
  const { data } = useChatBackground(channelId);
  const stored = data?.paint;
  const url = data?.photo_url;
  return useMemo(
    () => conversationBackgroundOf({ paint: stored, photo_url: url }),
    [stored, url],
  );
}

/**
 * The chapter's letters for the Letters background on the new chat: its
 * mark as text (`chapterMarkFor`, the rule every crest reads), so a chapter
 * whose organization keeps letters off shows its initials. Nothing until the
 * chapter has loaded.
 */
export function useChapterLetters(): string {
  const { data } = useCurrentChapter();
  return useMemo(() => (data ? chapterMarkFor(data).text : ""), [data]);
}

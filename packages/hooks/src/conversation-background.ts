import { useMemo, useState } from "react";
import {
  conversationBackgroundOf,
  type ConversationBackground,
} from "@repo/chat-core/chat-backgrounds";
import { CHAT_BACKGROUND_PHOTO, isDirectChannel } from "@repo/validation";
import { chapterMarkFor } from "./chapter-identity";
import {
  useChapterChatBackgroundWhile,
  useChatBackground,
} from "./use-chat-background";
import {
  useKeepChatBackground,
  useKeptChatBackground,
} from "./kept-chat-backgrounds";
import { useCurrentChapter } from "./use-chapters";

/**
 * What a conversation's screen knows of its channel from the channel list:
 * its id, its type, and its own background key (`background`, a
 * `chat_channels` column the list carries on every row; null when it follows
 * the chapter's default). A row without the key reads as following it.
 */
export interface BackgroundChannel {
  id: string;
  type?: string | null;
  background?: string | null;
}

/**
 * What the new chat on web and the phone draw behind a conversation's
 * messages (#3973, kept in the new look by Paul's pick of 2026-12-03 on
 * #6450): the channel's own background, else the chapter default, else
 * plain; Holiday in season, and Hanukkah's blue on its dates.
 * `useChatBackground` resolves all of that, and `conversationBackgroundOf`
 * (`@repo/chat-core/chat-backgrounds`) turns it into what to draw. `null` is
 * plain. A background is decoration and never holds up the conversation.
 *
 * **Before the channel's read answers** (#8028). The read comes with the
 * channel's messages (the channel's open, #7465), so until it lands the
 * loading conversation used to sit on plain and then change to the chapter's
 * pick with the messages. It draws what that read will say instead, from what
 * is already known: plain in a direct conversation (the API's rule); the
 * channel's own key from its list row (all but a photo, whose signed address
 * only the read has); else the chapter's default, from the chapter's own read
 * (in the app's first batch, and cached), with the same season and Hanukkah
 * rules; and before that read too, what the channel resolved to last time on
 * this device, so a cold start whose kept messages are already up doesn't
 * drop to plain in between. A guess can still be wrong where the cached list row or chapter
 * read is older than a change another officer made (a withdrawn own photo
 * too); the screen then changes to the read's answer when it lands.
 *
 * A photo is signed afresh on every read, so the chapter's photo and the
 * channel's read name the same file at two addresses: the address first
 * drawn is kept while the file is the same (`useSamePhotoAddress`), so the
 * photo isn't fetched and faded in twice.
 */
export function useConversationBackground(
  channel: BackgroundChannel | null,
): ConversationBackground | null {
  const channelId = channel?.id ?? null;
  const { data } = useChatBackground(channelId);
  const direct =
    channel !== null && isDirectChannel({ type: channel.type ?? "" });
  const own = channel?.background ?? null;
  const followsChapter =
    channelId !== null && data === undefined && !direct && !own;
  const { data: chapterRead } = useChapterChatBackgroundWhile(followsChapter);
  const chapter = followsChapter ? (chapterRead ?? null) : null;
  const stored = data?.paint;
  // Kept for the channel's next open before the list has arrived (#8037).
  useKeepChatBackground(channelId, stored);
  const kept = useKeptChatBackground(channelId);
  const url = useSamePhotoAddress(
    stored !== undefined ? data?.photo_url : chapter?.photo_url,
  );
  return useMemo(() => {
    if (stored !== undefined) {
      return conversationBackgroundOf({ paint: stored, photo_url: url });
    }
    if (channelId === null || direct) return null;
    if (own) {
      // A channel's own pick is never swapped by the season.
      return own === CHAT_BACKGROUND_PHOTO
        ? null
        : conversationBackgroundOf({ paint: own });
    }
    return chapter
      ? conversationBackgroundOf({ paint: chapter.paint, photo_url: url })
      : kept;
  }, [stored, url, channelId, direct, own, chapter, kept]);
}

/** A signed photo address without its signature: the file it names. */
function photoFile(address: string): string {
  const query = address.indexOf("?");
  return query === -1 ? address : address.slice(0, query);
}

/**
 * The photo address to draw: the one drawn before while it names the same
 * file, else the new one. Kept in state, set while rendering as React allows
 * for a value derived from the last render.
 */
function useSamePhotoAddress(
  address: string | null | undefined,
): string | null | undefined {
  const [kept, setKept] = useState(address);
  const same = !!address && !!kept && photoFile(address) === photoFile(kept);
  if (!same && address !== kept) setKept(address);
  return same ? kept : address;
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

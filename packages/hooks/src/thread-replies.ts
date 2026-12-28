import type { ChatMessage } from "@repo/chat-core/types";
import { formatLastReplyWhen } from "@repo/formatting";
import { MESSAGE_WORDS } from "@repo/validation";

/** The thread a message started, as the line under it says it. */
export type ThreadReplies = {
  count: number;
  /** "3 replies". */
  words: string;
  /** "Last reply today at 4 PM". */
  last: string | null;
  /** Up to three of who answered last. */
  senders: string[];
};

/** `null` while nobody has answered. */
export function threadReplies({
  thread,
}: Pick<ChatMessage, "thread">): ThreadReplies | null {
  if (!thread || thread.reply_count <= 0) return null;
  const when = thread.last_reply_at
    ? formatLastReplyWhen(thread.last_reply_at)
    : "";
  return {
    count: thread.reply_count,
    words: MESSAGE_WORDS.replies(thread.reply_count),
    last: when ? MESSAGE_WORDS.lastReplyAt(when) : null,
    senders: thread.recent_sender_ids.slice(0, 3),
  };
}

/** The same, read out. */
export const spokenReplies = ({
  words,
  last,
}: Pick<ThreadReplies, "words" | "last">) =>
  last ? `${words}, ${last}` : words;

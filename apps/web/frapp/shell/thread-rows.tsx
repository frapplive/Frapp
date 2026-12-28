"use client";

import type { MemberThread } from "@repo/hooks";
import {
  sidebarThreadRowLabel,
  sidebarThreadTitle,
} from "@repo/chat-core/threads";
import type { RawChatMessage } from "@repo/chat-core/types";
import { CHANNEL_LIST_WORDS } from "@repo/validation";
import type { ChatView } from "@/lib/chat/chat-links";
import { withThread } from "../chat/side-pane";
import { ThreadRow } from "@repo/ui/web/thread-row";
import {
  chatAddress,
  useGoToConversation,
  useOpenChannel,
} from "./open-channel";

/**
 * Whether the open thread is one of these rows, which then is the current
 * row in its conversation's place (Discord highlights only the thread).
 */
export function listsThread(
  threads: readonly MemberThread[] | undefined,
  threadId: string | null | undefined,
): boolean {
  return (
    !!threadId &&
    (threads ?? []).some((thread) => thread.thread_root_id === threadId)
  );
}

/**
 * A conversation's active threads, indented under its row (#5277, #5300;
 * Paul, 2026-12-17: "threads show up like they do in discord"), each joined
 * to the conversation by a line that curves into it, named by its parent's
 * words. Which threads show is `sidebarThreadsByChannel`'s rule; a
 * conversation with none draws nothing here.
 *
 * A thread with replies new to the member reads as an unread channel row
 * does (bold, with the dot, no number: a thread reply is not direct
 * address), a muted one is faint, and the one open beside its conversation
 * is the current row. Pressing one opens the thread beside its
 * conversation, on the page that shows the conversation's kind.
 *
 * `lead` is where the line drops from: the middle of the channel's `#`, or
 * of a conversation's face on Messages.
 */
export function ThreadRows({
  threads,
  ...rest
}: Omit<ThreadListProps, "threads"> & {
  threads: readonly MemberThread[] | undefined;
}) {
  // Most conversations have none: they draw nothing and read no router.
  if (!threads || threads.length === 0) return null;
  return <ThreadList threads={threads} {...rest} />;
}

interface ThreadListProps {
  threads: readonly MemberThread[];
  /** `#general`, or a conversation's people, for the spoken label. */
  channelLabel: string;
  view: ChatView;
  lead?: "channel" | "face";
}

function ThreadList({
  threads,
  channelLabel,
  view,
  lead = "channel",
}: ThreadListProps) {
  const go = useGoToConversation();
  const { threadId } = useOpenChannel();
  return (
    <ul
      aria-label={CHANNEL_LIST_WORDS.threadsIn(channelLabel)}
      className="fr:flex fr:flex-col"
      // A thread has no menu of its own yet: a right click here isn't the
      // whole list's (its filters), so it stops at the rows.
      onContextMenu={(event) => event.stopPropagation()}
    >
      {threads.map((thread, index) => {
        const title = sidebarThreadTitle(
          thread.root as unknown as RawChatMessage,
        );
        const unread = thread.unread_count > 0;
        const muted = thread.state === "muted";
        return (
          <ThreadRow
            key={thread.thread_root_id}
            title={title}
            label={sidebarThreadRowLabel({
              rootText: title,
              channelLabel,
              muted,
              unreadCount: thread.unread_count,
            })}
            from={lead}
            last={index === threads.length - 1}
            state={unread ? "unread" : muted ? "muted" : undefined}
            shown={thread.thread_root_id === threadId ? "page" : undefined}
            onClick={() =>
              go(
                withThread(
                  chatAddress(thread.channel_id, view),
                  thread.thread_root_id,
                ),
              )
            }
          />
        );
      })}
    </ul>
  );
}

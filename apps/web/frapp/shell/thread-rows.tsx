"use client";

import type { ComponentPropsWithoutRef } from "react";
import type { MemberThread } from "@repo/hooks";
import {
  sidebarThreadRowLabel,
  sidebarThreadTitle,
} from "@repo/chat-core/threads";
import type { RawChatMessage } from "@repo/chat-core/types";
import { CHANNEL_LIST_WORDS } from "@repo/validation";
import type { ChatView } from "@/lib/chat/chat-links";
import { withThread } from "../chat/side-pane";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { FOCUS_INSIDE_CLASS } from "@repo/ui/web/focus";
import { UnreadDot } from "@repo/ui/web/unread";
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

const ROW_CLASS =
  "fr:flex fr:h-nav-row-dense fr:w-full fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:pr-3 fr:pl-10 fr:text-left fr:text-label";

/** A whole list per state, as the channel rows': `cn` joins and never merges. */
const ROW_CLASSES = {
  current: "fr:bg-accent-subtle-bg fr:font-semibold fr:text-accent-text",
  unread: "fr:bg-transparent fr:font-bold fr:text-text fr:hover:bg-fill-hover",
  read: "fr:bg-transparent fr:font-regular fr:text-text-muted fr:hover:bg-fill-hover",
  muted:
    "fr:bg-transparent fr:font-regular fr:text-text-faint fr:hover:bg-fill-hover",
  /** What the panel beside the page shows, which is never the page's own row. */
  held: "fr:bg-held fr:font-regular fr:text-text",
} as const;

/**
 * One thread's row under the row it belongs to, joined to it by a line that
 * drops from that row and curves into this one, and carries on down to the
 * next. A conversation's threads and Frapp Intelligence's are both drawn
 * with it.
 */
export function ElbowRow({
  lead,
  last,
  state,
  children,
  ...props
}: Omit<ComponentPropsWithoutRef<"button">, "className"> & {
  lead: "channel" | "face";
  /** The last under its row: the line stops here. */
  last: boolean;
  state: keyof typeof ROW_CLASSES;
}) {
  const lineClass = lead === "face" ? "fr:left-7" : "fr:left-5";
  return (
    <li className="fr:relative fr:shrink-0">
      <span
        aria-hidden="true"
        className={cn(
          "fr:pointer-events-none fr:absolute fr:top-0 fr:h-1/2 fr:w-3 fr:rounded-bl-chip fr:border-b fr:border-l fr:border-line-strong",
          lineClass,
        )}
      />
      {last ? null : (
        <span
          aria-hidden="true"
          className={cn(
            "fr:pointer-events-none fr:absolute fr:top-1/2 fr:bottom-0 fr:border-l fr:border-line-strong",
            lineClass,
          )}
        />
      )}
      <button
        type="button"
        className={cn(
          ROW_CLASS,
          lead === "face" && "fr:pl-12",
          ROW_CLASSES[state],
          FOCUS_INSIDE_CLASS,
        )}
        {...props}
      >
        {children}
      </button>
    </li>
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
        const current = thread.thread_root_id === threadId;
        const state = current
          ? "current"
          : unread
            ? "unread"
            : muted
              ? "muted"
              : "read";
        return (
          <ElbowRow
            key={thread.thread_root_id}
            lead={lead}
            last={index === threads.length - 1}
            state={state}
            aria-current={current ? "page" : undefined}
            // New replies out of sight bring the list's unread pills.
            data-unread={unread && !current ? "true" : undefined}
            aria-label={sidebarThreadRowLabel({
              rootText: title,
              channelLabel,
              muted,
              unreadCount: thread.unread_count,
            })}
            onClick={() =>
              go(
                withThread(
                  chatAddress(thread.channel_id, view),
                  thread.thread_root_id,
                ),
              )
            }
          >
            <span className="fr:min-w-0 fr:flex-1 fr:truncate">
              <EmojiText text={title} />
            </span>
            {unread && !current ? (
              <span className="fr:mr-1.5">
                <UnreadDot />
              </span>
            ) : null}
          </ElbowRow>
        );
      })}
    </ul>
  );
}

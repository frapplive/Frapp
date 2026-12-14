import type { components } from "@repo/api-sdk";
import { TOMBSTONE_TEXT } from "@repo/chat-core/block-copy";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import { forwardedFromOf } from "@repo/chat-core/types";
import { formatDay } from "@repo/formatting";
import { isDirectChannel, MORE_PANE_WORDS } from "@repo/validation";
import {
  conversationTitle,
  resolveAuthorLabel,
  type DisplayNameMap,
  type NameResolver,
} from "./display-names";
import type { MemberThread } from "./member-threads";
import type { ChannelLink } from "./activity-rows";

/**
 * The member's own chat lists, as both apps draw them (#7871): Saved and
 * Threads (web's chat rail, the phone's chat home ⋯) and a channel's Links
 * (its details). What each row says is here once; each app draws the rows
 * and opens their targets its own way.
 */

/** Where a row opens: a message in its channel, or a thread. */
export interface ChatListTarget {
  channelId: string;
  threadRootId?: string;
  messageId?: string;
}

export interface ChatListRow {
  key: string;
  title: string;
  meta?: string;
  emphasis: "normal" | "read" | "unread";
  /** `null`: nothing to open (a channel the member can no longer read). */
  target: ChatListTarget | null;
}

/** A saved message, as `GET /v1/bookmarks` lists it. */
export type SavedEntry = components["schemas"]["BookmarkDto"];

/**
 * Saved (#462): who wrote it, then its day and words. One in a channel the
 * member can no longer read says Unavailable and opens nothing; a blocked
 * member's reads as the timeline's tombstone and still opens. Greyed where
 * there is nothing live to read.
 */
export function savedListRows(
  entries: readonly SavedEntry[],
  nameFor: NameResolver,
): (ChatListRow & { messageId: string })[] {
  return entries.map((entry) => {
    // `!== false`: an older cached answer has no such field.
    const available = entry.message_available !== false;
    const blocked = entry.message.sender_blocked === true;
    const preview = blocked
      ? TOMBSTONE_TEXT
      : replyPreviewText({
          ...entry.message,
          forwarded_from: forwardedFromOf(entry.message.forwarded_from),
        });
    return {
      key: entry.id,
      messageId: entry.message_id,
      emphasis:
        blocked || entry.message.is_deleted || !available ? "read" : "normal",
      title: available
        ? resolveAuthorLabel(entry.message, nameFor, null)
        : MORE_PANE_WORDS.unavailable,
      meta: available
        ? `${formatDay(entry.message.created_at)} · ${preview}`
        : undefined,
      target: available
        ? {
            channelId: entry.message.channel_id,
            threadRootId: entry.message.thread_root_id ?? undefined,
            messageId: entry.message_id,
          }
        : null,
    };
  });
}

/**
 * How a thread's row names its conversation, as the conversation's own
 * header does: a channel with its "#", a group by its name or its people.
 */
export function threadPlaceOf(
  channels: readonly {
    id: string;
    name: string;
    type: string;
    member_ids?: string[] | null;
  }[],
  viewerId: string | null,
  names: DisplayNameMap,
): (channelId: string) => string | null {
  const byId = new Map(channels.map((channel) => [channel.id, channel]));
  return (channelId) => {
    const channel = byId.get(channelId);
    if (!channel) return null;
    return isDirectChannel(channel)
      ? conversationTitle(channel, viewerId, names)
      : `# ${channel.name}`;
  };
}

/**
 * Threads (#4960): the conversation and the parent's words, then its
 * replies and how many are new; bold while any are new.
 */
export function threadListRows(
  threads: readonly MemberThread[],
  placeOf: (channelId: string) => string | null,
): ChatListRow[] {
  return threads.map((thread) => {
    const place = placeOf(thread.channel_id);
    const words = replyPreviewText({
      ...thread.root,
      forwarded_from: forwardedFromOf(thread.root.forwarded_from),
    });
    return {
      key: thread.thread_root_id,
      emphasis: thread.unread_count > 0 ? "unread" : "read",
      title: place ? `${place} · ${words}` : words,
      meta: [
        MORE_PANE_WORDS.replies(thread.reply_count),
        thread.unread_count > 0
          ? MORE_PANE_WORDS.newReplies(thread.unread_count)
          : null,
      ]
        .filter(Boolean)
        .join(" · "),
      target: {
        channelId: thread.channel_id,
        threadRootId: thread.thread_root_id,
      },
    };
  });
}

export interface LinkListRow {
  key: string;
  id: string;
  url: string;
  title: string;
  meta: string;
  /** Marked done, or hidden, by the member: greyed, its check on. */
  done: boolean;
}

/**
 * A channel's Links (#5779, #5809): the form's title (or its site), who
 * posted it and when, and Done once the member marked it.
 */
export function linkListRows(links: readonly ChannelLink[]): LinkListRow[] {
  return links.map((link) => {
    const done = link.state !== null;
    return {
      key: link.id,
      id: link.id,
      url: link.url,
      title: link.title ?? link.host,
      meta: [
        link.posted_by_name,
        formatDay(link.posted_at),
        done ? MORE_PANE_WORDS.done : null,
      ]
        .filter(Boolean)
        .join(" · "),
      done,
    };
  });
}

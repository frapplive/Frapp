import {
  withForwardedMasked,
  type BlockState,
  type ThreadRow,
} from "@repo/chat-core/blocks";
import { replyPreviewText } from "@repo/chat-core/reply-preview";
import {
  channelRowActions,
  resolveAuthorLabel,
  type ChannelRowActionGroups,
} from "@repo/hooks";

/** The header's first line while there is no parent to name. */
export const THREAD_HEADER_FALLBACK_TITLE = "Thread";

export interface ThreadHeaderLines {
  /** The first line: the parent's words, or "Thread". */
  title: string;
  /** The second line: "Author · #channel", or the channel alone. */
  subtitle: string;
}

/**
 * What an open thread's header says on the phone (#4297, slice 5; option B
 * of the proposal, picked 2026-11-12): the parent's words, as Discord names a
 * thread by its first message, over who wrote it and where. The words are the
 * ones a quote of the parent shows (`replyPreviewText`): its text on one line,
 * a card's body, or "Attachment" for files alone. A parent with nothing to show by name, still
 * loading, deleted, or from someone the viewer blocked (drawn as a tombstone
 * or held), keeps "Thread" over the channel, and never names the blocked
 * member. A forward whose original author the viewer blocked shows
 * "Forwarded a message" (or its forwarder's comment), never the copy's text
 * (#4864).
 */
export function threadHeaderLines({
  root,
  viewerId,
  nameFor,
  channelTitle,
  blockState,
}: {
  /** The parent as the screen draws it, after the block list. */
  root: ThreadRow | null;
  viewerId: string | null;
  nameFor: (userId: string) => string | null;
  channelTitle: string;
  /** The viewer's block list, which can hide a forward's copy. */
  blockState: BlockState;
}): ThreadHeaderLines {
  if (!root || root.visibility !== "visible" || root.message.is_deleted) {
    return { title: THREAD_HEADER_FALLBACK_TITLE, subtitle: channelTitle };
  }
  const message = root.message;
  return {
    title: replyPreviewText(withForwardedMasked(message, blockState, viewerId)),
    subtitle: `${resolveAuthorLabel(message, nameFor, viewerId)} · ${channelTitle}`,
  };
}

/**
 * What a double tap on the header's channel name does (#6535), said after the
 * name and description, which stay the screen's heading (#6555).
 */
export const CHANNEL_OPTIONS_HINT = "Opens the channel's options.";

/**
 * The open channel's menu, from its header (#6535): the Chats list's
 * long-press rows (`channelRowActions`), less what makes no sense from
 * inside the channel. Mark as read is never offered (opening it read it),
 * nor Arrange channels (a list's job) or Delete channel, which Edit channel
 * holds at its foot, so a stray tap in the header never reaches it.
 */
export function channelHeaderActions({
  channel,
  pinned,
  permissions,
}: {
  channel: { type: string; name: string; hidden?: boolean | null };
  /** `null` while the member's pins aren't known, which offers no Pin row. */
  pinned: boolean | null;
  permissions: readonly string[] | null | undefined;
}): ChannelRowActionGroups {
  const actions = channelRowActions({
    channel,
    unread: false,
    pinned,
    permissions,
    surface: { copyLink: false, edit: true, arrange: false },
  });
  return {
    member: actions.member,
    officer: actions.officer.filter((key) => key !== "delete"),
  };
}
